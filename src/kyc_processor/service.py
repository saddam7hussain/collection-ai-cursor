from typing import List, Dict, Any, Optional
from datetime import datetime
import logging

from ..models.kyc_address import (
    KYCAddress, 
    KYCAddressRequest, 
    KYCAddressResponse,
    DocumentRegenerationRequest,
    DocumentRegenerationResponse
)
from ..database.connection import DatabaseManager, get_database_manager
from .csv_processor import CSVProcessor

logger = logging.getLogger(__name__)


class KYCAddressService:
    """Service for handling KYC address operations"""
    
    def __init__(self, db_manager: Optional[DatabaseManager] = None):
        """Initialize KYC address service"""
        self.db_manager = db_manager or get_database_manager()
        self.csv_processor = CSVProcessor()
    
    def get_kyc_addresses_by_lans(self, lan_numbers: List[str]) -> KYCAddressResponse:
        """
        Get KYC addresses for given LAN numbers from database
        
        Args:
            lan_numbers: List of loan application numbers
            
        Returns:
            KYCAddressResponse containing the address data
        """
        try:
            logger.info(f"Fetching KYC addresses for {len(lan_numbers)} LAN numbers")
            
            # Validate LAN numbers first
            validation_result = self.db_manager.validate_lan_numbers(lan_numbers)
            invalid_lans = [lan for lan, is_valid in validation_result.items() if not is_valid]
            
            if invalid_lans:
                logger.warning(f"Invalid LAN numbers found: {invalid_lans}")
            
            # Get KYC address data from database
            address_data = self.db_manager.get_kyc_address_data(lan_numbers)
            
            # Convert to KYCAddress models
            addresses = []
            for data in address_data:
                address = KYCAddress(
                    lan=data['lan'],
                    flat_no=data.get('flat_no'),
                    building=data.get('building'),
                    street_address=data.get('street_address'),
                    area=data.get('area'),
                    landmark=data.get('landmark'),
                    city=data.get('city'),
                    lender_state_id=data.get('lender_state_id'),
                    pincode=data.get('pincode')
                )
                addresses.append(address)
            
            logger.info(f"Successfully fetched {len(addresses)} KYC addresses")
            
            return KYCAddressResponse(
                addresses=addresses,
                total_count=len(addresses),
                processed_at=datetime.now()
            )
            
        except Exception as e:
            logger.error(f"Error fetching KYC addresses: {e}")
            raise
    
    def get_kyc_addresses_from_csv(self, csv_file_path: str) -> KYCAddressResponse:
        """
        Get KYC addresses for LAN numbers from CSV file
        
        Args:
            csv_file_path: Path to CSV file containing LAN numbers
            
        Returns:
            KYCAddressResponse containing the address data
        """
        try:
            # Read LAN numbers from CSV
            lan_numbers = self.csv_processor.read_lans_from_csv(csv_file_path)
            
            if not lan_numbers:
                logger.warning("No LAN numbers found in CSV file")
                return KYCAddressResponse(
                    addresses=[],
                    total_count=0,
                    processed_at=datetime.now()
                )
            
            # Get KYC addresses for these LAN numbers
            return self.get_kyc_addresses_by_lans(lan_numbers)
            
        except Exception as e:
            logger.error(f"Error processing KYC addresses from CSV: {e}")
            raise
    
    def export_kyc_addresses_to_csv(
        self, 
        lan_numbers: List[str], 
        output_file: str
    ) -> Dict[str, Any]:
        """
        Export KYC addresses to CSV file
        
        Args:
            lan_numbers: List of loan application numbers
            output_file: Path to output CSV file
            
        Returns:
            Dictionary containing export status and statistics
        """
        try:
            # Get KYC addresses
            response = self.get_kyc_addresses_by_lans(lan_numbers)
            
            # Convert to dictionaries for CSV export
            address_dicts = [address.dict() for address in response.addresses]
            
            # Export to CSV
            success = self.csv_processor.export_kyc_addresses_to_csv(address_dicts, output_file)
            
            return {
                "success": success,
                "total_addresses": len(address_dicts),
                "output_file": output_file,
                "exported_at": datetime.now()
            }
            
        except Exception as e:
            logger.error(f"Error exporting KYC addresses to CSV: {e}")
            raise
    
    def merge_csv_files_and_get_addresses(
        self, 
        lan_csv_file: str, 
        address_csv_file: str
    ) -> Dict[str, Any]:
        """
        Merge LAN CSV and address CSV files and return combined data
        
        Args:
            lan_csv_file: Path to CSV file containing LAN numbers
            address_csv_file: Path to CSV file containing address data
            
        Returns:
            Dictionary containing merged data and statistics
        """
        try:
            # Merge CSV files
            merged_data = self.csv_processor.merge_lan_and_address_data(
                lan_csv_file, 
                address_csv_file
            )
            
            # Convert merged data to KYCAddress models where possible
            addresses = []
            for data in merged_data:
                try:
                    address = KYCAddress(
                        lan=data.get('LAN') or data.get('lan', ''),
                        flat_no=data.get('flat_no'),
                        building=data.get('building'),
                        street_address=data.get('street_address'),
                        area=data.get('area'),
                        landmark=data.get('landmark'),
                        city=data.get('city'),
                        lender_state_id=data.get('lender_state_id'),
                        pincode=data.get('pincode')
                    )
                    addresses.append(address)
                except Exception as e:
                    logger.warning(f"Could not create KYCAddress from data: {data}, error: {e}")
            
            return {
                "merged_data": merged_data,
                "validated_addresses": [addr.dict() for addr in addresses],
                "total_merged_records": len(merged_data),
                "total_validated_addresses": len(addresses),
                "processed_at": datetime.now()
            }
            
        except Exception as e:
            logger.error(f"Error merging CSV files: {e}")
            raise
    
    def validate_lan_numbers(self, lan_numbers: List[str]) -> Dict[str, Any]:
        """
        Validate if given LAN numbers exist in the database
        
        Args:
            lan_numbers: List of loan application numbers to validate
            
        Returns:
            Dictionary containing validation results
        """
        try:
            validation_result = self.db_manager.validate_lan_numbers(lan_numbers)
            
            valid_lans = [lan for lan, is_valid in validation_result.items() if is_valid]
            invalid_lans = [lan for lan, is_valid in validation_result.items() if not is_valid]
            
            return {
                "total_checked": len(lan_numbers),
                "valid_count": len(valid_lans),
                "invalid_count": len(invalid_lans),
                "valid_lans": valid_lans,
                "invalid_lans": invalid_lans,
                "validation_results": validation_result,
                "validated_at": datetime.now()
            }
            
        except Exception as e:
            logger.error(f"Error validating LAN numbers: {e}")
            raise
    
    def get_formatted_address_for_document(self, lan: str) -> Optional[str]:
        """
        Get formatted address string for a specific LAN for document generation
        
        Args:
            lan: Loan application number
            
        Returns:
            Formatted address string or None if not found
        """
        try:
            response = self.get_kyc_addresses_by_lans([lan])
            
            if response.addresses:
                return response.addresses[0].get_formatted_address()
            
            return None
            
        except Exception as e:
            logger.error(f"Error getting formatted address for LAN {lan}: {e}")
            return None