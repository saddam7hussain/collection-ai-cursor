"""
IP Whitelisting Service

Manages IP whitelisting for agencies like AchieversBpo
Based on the specific issue where "IP is not white listed with Paytm"
"""
from typing import List, Dict, Any, Optional, Set
from dataclasses import dataclass
from datetime import datetime, timedelta
import ipaddress
import structlog
from sqlalchemy.orm import Session
from sqlalchemy import Column, Integer, String, DateTime, Boolean, Text, create_engine
from sqlalchemy.ext.declarative import declarative_base
from sqlalchemy.sql import func

logger = structlog.get_logger()

Base = declarative_base()


@dataclass
class AgencyIPConfig:
    """Configuration for agency IP addresses"""
    agency_name: str
    contact_email: str
    ip_addresses: List[str]
    subnet_ranges: List[str] = None
    notes: str = ""


class IPWhitelist(Base):
    """IP Whitelist database model"""
    
    __tablename__ = "ip_whitelist"
    
    id = Column(Integer, primary_key=True, index=True)
    ip_address = Column(String(45), nullable=False, index=True)  # Support IPv6
    subnet_mask = Column(String(18))  # For CIDR notation like /24
    agency_name = Column(String(255), nullable=False, index=True)
    contact_email = Column(String(255))
    description = Column(Text)
    
    # Status tracking
    is_active = Column(Boolean, default=True)
    added_by = Column(String(255))
    approved_by = Column(String(255))
    approval_status = Column(String(50), default="pending")  # pending, approved, rejected
    
    # Timestamps
    created_at = Column(DateTime, default=func.now())
    approved_at = Column(DateTime)
    last_used = Column(DateTime)
    
    # Monitoring
    access_count = Column(Integer, default=0)
    last_access_attempt = Column(DateTime)
    
    def __repr__(self):
        return f"<IPWhitelist(ip='{self.ip_address}', agency='{self.agency_name}', status='{self.approval_status}')>"


class IPWhitelistService:
    """Service for managing IP whitelisting"""
    
    def __init__(self, db_session: Session):
        self.db = db_session
        
        # Known agency configurations based on the GitHub issue
        self.known_agencies = {
            "achieversbpo": AgencyIPConfig(
                agency_name="AchieversBpo",
                contact_email="sangeeta.shokeen@achieversbpo.com",
                ip_addresses=[],  # Would be populated with actual IPs
                notes="Agency facing Connect Pro connectivity issues - Dec 23, 2025"
            )
        }
    
    async def check_ip_whitelisted(self, ip_address: str, agency_name: str = None) -> Dict[str, Any]:
        """Check if an IP address is whitelisted"""
        
        result = {
            "ip_address": ip_address,
            "whitelisted": False,
            "agency_name": agency_name,
            "whitelist_entry": None,
            "checked_at": datetime.utcnow().isoformat(),
            "access_allowed": False
        }
        
        try:
            # Validate IP address format
            ip_obj = ipaddress.ip_address(ip_address)
            
            # Query exact match first
            exact_match = self.db.query(IPWhitelist).filter(
                IPWhitelist.ip_address == ip_address,
                IPWhitelist.is_active == True,
                IPWhitelist.approval_status == "approved"
            ).first()
            
            if exact_match:
                result.update({
                    "whitelisted": True,
                    "access_allowed": True,
                    "whitelist_entry": {
                        "id": exact_match.id,
                        "agency_name": exact_match.agency_name,
                        "description": exact_match.description,
                        "approved_by": exact_match.approved_by,
                        "approved_at": exact_match.approved_at.isoformat() if exact_match.approved_at else None
                    }
                })
                
                # Update access tracking
                exact_match.access_count += 1
                exact_match.last_used = datetime.utcnow()
                self.db.commit()
                
                return result
            
            # Check subnet ranges if no exact match
            subnet_entries = self.db.query(IPWhitelist).filter(
                IPWhitelist.subnet_mask.isnot(None),
                IPWhitelist.is_active == True,
                IPWhitelist.approval_status == "approved"
            ).all()
            
            for entry in subnet_entries:
                try:
                    network = ipaddress.ip_network(f"{entry.ip_address}/{entry.subnet_mask.strip('/')}", strict=False)
                    if ip_obj in network:
                        result.update({
                            "whitelisted": True,
                            "access_allowed": True,
                            "whitelist_entry": {
                                "id": entry.id,
                                "agency_name": entry.agency_name,
                                "network_range": str(network),
                                "description": entry.description,
                                "approved_by": entry.approved_by
                            }
                        })
                        
                        # Update access tracking
                        entry.access_count += 1
                        entry.last_used = datetime.utcnow()
                        self.db.commit()
                        
                        return result
                        
                except Exception as e:
                    logger.warning("Invalid subnet entry", entry_id=entry.id, error=str(e))
            
            # Log access attempt for non-whitelisted IP
            await self._log_access_attempt(ip_address, agency_name, allowed=False)
            
        except ValueError as e:
            result["error"] = f"Invalid IP address format: {str(e)}"
        except Exception as e:
            logger.error("Error checking IP whitelist", ip_address=ip_address, error=str(e))
            result["error"] = str(e)
            
        return result
    
    async def add_ip_to_whitelist(
        self, 
        ip_address: str, 
        agency_name: str,
        contact_email: str = None,
        description: str = None,
        added_by: str = None,
        subnet_mask: str = None
    ) -> Dict[str, Any]:
        """Add an IP address to the whitelist"""
        
        result = {
            "success": False,
            "ip_address": ip_address,
            "agency_name": agency_name,
            "message": ""
        }
        
        try:
            # Validate IP address
            ipaddress.ip_address(ip_address)
            
            # Check if already exists
            existing = self.db.query(IPWhitelist).filter(
                IPWhitelist.ip_address == ip_address,
                IPWhitelist.agency_name == agency_name
            ).first()
            
            if existing:
                if existing.is_active and existing.approval_status == "approved":
                    result["message"] = "IP address already whitelisted and active"
                    result["success"] = True
                    return result
                else:
                    # Reactivate existing entry
                    existing.is_active = True
                    existing.approval_status = "pending"
                    existing.created_at = datetime.utcnow()
                    result["message"] = "Existing IP entry reactivated, pending approval"
            else:
                # Create new entry
                new_entry = IPWhitelist(
                    ip_address=ip_address,
                    subnet_mask=subnet_mask,
                    agency_name=agency_name,
                    contact_email=contact_email or self._get_agency_contact(agency_name),
                    description=description or f"IP for {agency_name}",
                    added_by=added_by or "system",
                    approval_status="pending"
                )
                
                self.db.add(new_entry)
                result["message"] = "IP address added to whitelist, pending approval"
            
            self.db.commit()
            result["success"] = True
            
            # Send notification for approval
            await self._notify_for_approval(ip_address, agency_name)
            
        except ValueError as e:
            result["message"] = f"Invalid IP address format: {str(e)}"
        except Exception as e:
            logger.error("Error adding IP to whitelist", ip_address=ip_address, error=str(e))
            result["message"] = f"Error adding IP: {str(e)}"
            
        return result
    
    async def approve_ip_whitelist(self, ip_address: str, agency_name: str, approved_by: str) -> Dict[str, Any]:
        """Approve an IP whitelist entry"""
        
        result = {"success": False, "message": ""}
        
        try:
            entry = self.db.query(IPWhitelist).filter(
                IPWhitelist.ip_address == ip_address,
                IPWhitelist.agency_name == agency_name,
                IPWhitelist.approval_status == "pending"
            ).first()
            
            if not entry:
                result["message"] = "No pending whitelist entry found"
                return result
            
            entry.approval_status = "approved"
            entry.approved_by = approved_by
            entry.approved_at = datetime.utcnow()
            
            self.db.commit()
            
            result.update({
                "success": True,
                "message": f"IP {ip_address} approved for {agency_name}"
            })
            
            # Notify agency of approval
            await self._notify_agency_approval(entry)
            
        except Exception as e:
            logger.error("Error approving IP whitelist", ip_address=ip_address, error=str(e))
            result["message"] = f"Error approving IP: {str(e)}"
            
        return result
    
    async def bulk_add_agency_ips(self, agency_config: AgencyIPConfig) -> Dict[str, Any]:
        """Bulk add IPs for an agency like AchieversBpo"""
        
        results = {
            "agency_name": agency_config.agency_name,
            "total_ips": len(agency_config.ip_addresses),
            "added_successfully": 0,
            "already_existed": 0,
            "errors": [],
            "details": []
        }
        
        for ip_address in agency_config.ip_addresses:
            try:
                result = await self.add_ip_to_whitelist(
                    ip_address=ip_address,
                    agency_name=agency_config.agency_name,
                    contact_email=agency_config.contact_email,
                    description=f"{agency_config.agency_name} IP - {agency_config.notes}",
                    added_by="bulk_import"
                )
                
                if result["success"]:
                    if "already" in result["message"]:
                        results["already_existed"] += 1
                    else:
                        results["added_successfully"] += 1
                else:
                    results["errors"].append(f"{ip_address}: {result['message']}")
                    
                results["details"].append({
                    "ip_address": ip_address,
                    "result": result
                })
                
            except Exception as e:
                error_msg = f"{ip_address}: {str(e)}"
                results["errors"].append(error_msg)
                logger.error("Error in bulk IP add", ip_address=ip_address, error=str(e))
        
        return results
    
    async def diagnose_achieversbpo_ip_issue(self) -> Dict[str, Any]:
        """
        Specific diagnosis for AchieversBpo IP whitelisting issue
        mentioned in the GitHub issue
        """
        
        diagnosis = {
            "agency": "AchieversBpo",
            "issue": "IP is not white listed with Paytm",
            "reported_by": "sangeeta.shokeen@achieversbpo.com",
            "diagnosis_time": datetime.utcnow().isoformat(),
            "current_status": {},
            "required_actions": []
        }
        
        # Check current whitelist status for AchieversBpo
        achieversbpo_entries = self.db.query(IPWhitelist).filter(
            IPWhitelist.agency_name.ilike("%achievers%")
        ).all()
        
        diagnosis["current_status"] = {
            "total_entries": len(achieversbpo_entries),
            "active_entries": len([e for e in achieversbpo_entries if e.is_active]),
            "approved_entries": len([e for e in achieversbpo_entries if e.approval_status == "approved"]),
            "pending_entries": len([e for e in achieversbpo_entries if e.approval_status == "pending"])
        }
        
        if not achieversbpo_entries:
            diagnosis["required_actions"].extend([
                "Get current IP addresses from AchieversBpo IT team",
                "Add IPs to Paytm whitelist configuration",
                "Test Connect Pro connectivity after whitelisting"
            ])
        elif diagnosis["current_status"]["approved_entries"] == 0:
            diagnosis["required_actions"].extend([
                "Approve pending IP whitelist entries",
                "Verify IP addresses are still current",
                "Test connectivity after approval"
            ])
        else:
            diagnosis["required_actions"].extend([
                "Verify IPs are correctly configured in network equipment",
                "Check if agency IP addresses have changed",
                "Test end-to-end connectivity"
            ])
        
        return diagnosis
    
    def _get_agency_contact(self, agency_name: str) -> str:
        """Get contact email for known agencies"""
        agency_key = agency_name.lower().replace(" ", "")
        if agency_key in self.known_agencies:
            return self.known_agencies[agency_key].contact_email
        return ""
    
    async def _log_access_attempt(self, ip_address: str, agency_name: str = None, allowed: bool = False):
        """Log access attempts for monitoring"""
        # In a real implementation, would log to access log table
        logger.info(
            "IP access attempt",
            ip_address=ip_address,
            agency_name=agency_name,
            allowed=allowed,
            timestamp=datetime.utcnow().isoformat()
        )
    
    async def _notify_for_approval(self, ip_address: str, agency_name: str):
        """Notify administrators for IP approval"""
        # In a real implementation, would send notifications
        logger.info(
            "IP whitelist approval needed",
            ip_address=ip_address,
            agency_name=agency_name
        )
    
    async def _notify_agency_approval(self, entry: IPWhitelist):
        """Notify agency of IP approval"""
        # In a real implementation, would send email notification
        logger.info(
            "IP whitelist approved",
            ip_address=entry.ip_address,
            agency_name=entry.agency_name,
            contact_email=entry.contact_email
        )