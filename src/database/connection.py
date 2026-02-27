import os
from typing import Optional, List, Dict, Any
from sqlalchemy import create_engine, text
from sqlalchemy.engine import Engine
from sqlalchemy.exc import SQLAlchemyError
import logging
from dotenv import load_dotenv

load_dotenv()

logger = logging.getLogger(__name__)


class DatabaseManager:
    """Database manager for handling loan book and KYC address queries"""
    
    def __init__(self, database_url: Optional[str] = None):
        """Initialize database manager with connection"""
        self.database_url = database_url or os.getenv('DATABASE_URL')
        if not self.database_url:
            # Construct database URL from individual components
            db_host = os.getenv('DB_HOST', 'localhost')
            db_port = os.getenv('DB_PORT', '5432')
            db_name = os.getenv('DB_NAME', 'loan_db')
            db_user = os.getenv('DB_USER', 'username')
            db_password = os.getenv('DB_PASSWORD', 'password')
            
            self.database_url = f"postgresql://{db_user}:{db_password}@{db_host}:{db_port}/{db_name}"
        
        self.engine: Optional[Engine] = None
        self._connect()
    
    def _connect(self):
        """Establish database connection"""
        try:
            self.engine = create_engine(self.database_url)
            # Test connection
            with self.engine.connect() as conn:
                conn.execute(text("SELECT 1"))
            logger.info("Database connection established successfully")
        except SQLAlchemyError as e:
            logger.error(f"Failed to connect to database: {e}")
            raise
    
    def get_kyc_address_data(self, lan_numbers: List[str]) -> List[Dict[str, Any]]:
        """
        Execute the KYC address query for given LAN numbers
        
        Args:
            lan_numbers: List of loan application numbers
            
        Returns:
            List of dictionaries containing KYC address data
        """
        if not self.engine:
            raise RuntimeError("Database connection not established")
        
        if not lan_numbers:
            raise ValueError("LAN numbers list cannot be empty")
        
        # Prepare the IN clause for the SQL query
        lan_placeholders = ', '.join([f"'{lan}'" for lan in lan_numbers])
        
        query = f"""
        SELECT 
            l.application_no AS LAN,
            c.flat_no,
            c.building,
            c.street_address,
            c.area,
            c.landmark,
            c.city,
            c.lender_state_id,
            c.pincode
        FROM loan_book l
        INNER JOIN loan_book_contact_info c ON l.id = c.loan_book_id
        WHERE l.application_no IN ({lan_placeholders}) 
        AND c.address_type = 'KYC'
        ORDER BY l.application_no;
        """
        
        try:
            with self.engine.connect() as conn:
                result = conn.execute(text(query))
                rows = result.fetchall()
                
                # Convert rows to dictionaries
                columns = result.keys()
                return [dict(zip(columns, row)) for row in rows]
                
        except SQLAlchemyError as e:
            logger.error(f"Error executing KYC address query: {e}")
            raise
    
    def validate_lan_numbers(self, lan_numbers: List[str]) -> Dict[str, bool]:
        """
        Validate if given LAN numbers exist in the loan_book table
        
        Args:
            lan_numbers: List of loan application numbers to validate
            
        Returns:
            Dictionary mapping LAN numbers to their existence status
        """
        if not self.engine:
            raise RuntimeError("Database connection not established")
        
        if not lan_numbers:
            return {}
        
        lan_placeholders = ', '.join([f"'{lan}'" for lan in lan_numbers])
        
        query = f"""
        SELECT application_no 
        FROM loan_book 
        WHERE application_no IN ({lan_placeholders})
        """
        
        try:
            with self.engine.connect() as conn:
                result = conn.execute(text(query))
                existing_lans = {row[0] for row in result.fetchall()}
                
            return {lan: lan in existing_lans for lan in lan_numbers}
            
        except SQLAlchemyError as e:
            logger.error(f"Error validating LAN numbers: {e}")
            raise
    
    def get_loan_info(self, lan_numbers: List[str]) -> List[Dict[str, Any]]:
        """
        Get basic loan information for given LAN numbers
        
        Args:
            lan_numbers: List of loan application numbers
            
        Returns:
            List of dictionaries containing loan information
        """
        if not self.engine:
            raise RuntimeError("Database connection not established")
        
        if not lan_numbers:
            return []
        
        lan_placeholders = ', '.join([f"'{lan}'" for lan in lan_numbers])
        
        query = f"""
        SELECT 
            application_no AS LAN,
            id as loan_book_id,
            created_at,
            updated_at
        FROM loan_book 
        WHERE application_no IN ({lan_placeholders})
        ORDER BY application_no;
        """
        
        try:
            with self.engine.connect() as conn:
                result = conn.execute(text(query))
                rows = result.fetchall()
                
                columns = result.keys()
                return [dict(zip(columns, row)) for row in rows]
                
        except SQLAlchemyError as e:
            logger.error(f"Error fetching loan info: {e}")
            raise
    
    def close(self):
        """Close database connection"""
        if self.engine:
            self.engine.dispose()
            logger.info("Database connection closed")


# Singleton instance
_db_manager: Optional[DatabaseManager] = None


def get_database_manager() -> DatabaseManager:
    """Get or create database manager instance"""
    global _db_manager
    if _db_manager is None:
        _db_manager = DatabaseManager()
    return _db_manager