import pandas as pd
import logging
from typing import List, Dict, Any, Optional, Tuple
from pathlib import Path
import os

logger = logging.getLogger(__name__)


class CSVProcessor:
    """Processor for handling CSV files related to KYC address data"""
    
    def __init__(self, data_directory: str = "data/csv"):
        """Initialize CSV processor with data directory"""
        self.data_directory = Path(data_directory)
        self.data_directory.mkdir(parents=True, exist_ok=True)
    
    def read_lans_from_csv(self, file_path: str) -> List[str]:
        """
        Read LAN numbers from CSV file
        
        Args:
            file_path: Path to the CSV file containing LAN numbers
            
        Returns:
            List of LAN numbers
        """
        try:
            file_path = Path(file_path)
            if not file_path.exists():
                logger.error(f"CSV file not found: {file_path}")
                return []
            
            df = pd.read_csv(file_path)
            logger.info(f"Read CSV file with shape: {df.shape}")
            logger.info(f"Columns: {list(df.columns)}")
            
            # Try to find LAN column with different possible names
            lan_column = None
            possible_lan_columns = ['LAN', 'lan', 'application_no', 'Application_No', 'Loan_Application_Number']
            
            for col in possible_lan_columns:
                if col in df.columns:
                    lan_column = col
                    break
            
            if lan_column is None:
                # If no standard LAN column found, use first column
                lan_column = df.columns[0]
                logger.warning(f"No standard LAN column found, using first column: {lan_column}")
            
            # Extract LAN numbers and clean them
            lan_numbers = df[lan_column].astype(str).str.strip().tolist()
            
            # Remove empty/null values
            lan_numbers = [lan for lan in lan_numbers if lan and lan != 'nan' and lan != '']
            
            logger.info(f"Extracted {len(lan_numbers)} LAN numbers from {file_path}")
            return lan_numbers
            
        except Exception as e:
            logger.error(f"Error reading LAN numbers from CSV {file_path}: {e}")
            return []
    
    def read_sample_address_data(self, file_path: str) -> List[Dict[str, Any]]:
        """
        Read sample address data from CSV file
        
        Args:
            file_path: Path to the CSV file containing sample address data
            
        Returns:
            List of dictionaries containing address data
        """
        try:
            file_path = Path(file_path)
            if not file_path.exists():
                logger.error(f"CSV file not found: {file_path}")
                return []
            
            df = pd.read_csv(file_path)
            logger.info(f"Read sample address CSV with shape: {df.shape}")
            logger.info(f"Columns: {list(df.columns)}")
            
            # Clean column names - remove extra spaces and standardize
            df.columns = df.columns.str.strip()
            
            # Convert to list of dictionaries
            address_data = df.to_dict('records')
            
            # Clean data - replace NaN with None
            cleaned_data = []
            for record in address_data:
                cleaned_record = {}
                for key, value in record.items():
                    if pd.isna(value):
                        cleaned_record[key] = None
                    else:
                        cleaned_record[key] = str(value).strip() if value else None
                cleaned_data.append(cleaned_record)
            
            logger.info(f"Processed {len(cleaned_data)} address records from {file_path}")
            return cleaned_data
            
        except Exception as e:
            logger.error(f"Error reading sample address data from CSV {file_path}: {e}")
            return []
    
    def export_kyc_addresses_to_csv(self, addresses: List[Dict[str, Any]], output_file: str) -> bool:
        """
        Export KYC address data to CSV file
        
        Args:
            addresses: List of address dictionaries to export
            output_file: Path where to save the CSV file
            
        Returns:
            True if export successful, False otherwise
        """
        try:
            if not addresses:
                logger.warning("No address data to export")
                return False
            
            df = pd.DataFrame(addresses)
            
            # Ensure output directory exists
            output_path = Path(output_file)
            output_path.parent.mkdir(parents=True, exist_ok=True)
            
            # Export to CSV
            df.to_csv(output_path, index=False)
            logger.info(f"Exported {len(addresses)} address records to {output_file}")
            return True
            
        except Exception as e:
            logger.error(f"Error exporting addresses to CSV {output_file}: {e}")
            return False
    
    def validate_csv_structure(self, file_path: str, expected_columns: List[str]) -> Tuple[bool, List[str]]:
        """
        Validate CSV file structure against expected columns
        
        Args:
            file_path: Path to the CSV file to validate
            expected_columns: List of expected column names
            
        Returns:
            Tuple of (is_valid, missing_columns)
        """
        try:
            file_path = Path(file_path)
            if not file_path.exists():
                return False, ["File does not exist"]
            
            df = pd.read_csv(file_path, nrows=1)  # Read just header
            actual_columns = set(df.columns.str.strip())
            expected_columns_set = set(expected_columns)
            
            missing_columns = list(expected_columns_set - actual_columns)
            is_valid = len(missing_columns) == 0
            
            return is_valid, missing_columns
            
        except Exception as e:
            logger.error(f"Error validating CSV structure {file_path}: {e}")
            return False, [str(e)]
    
    def get_file_stats(self, file_path: str) -> Dict[str, Any]:
        """
        Get statistics about a CSV file
        
        Args:
            file_path: Path to the CSV file
            
        Returns:
            Dictionary containing file statistics
        """
        try:
            file_path = Path(file_path)
            if not file_path.exists():
                return {"error": "File does not exist"}
            
            df = pd.read_csv(file_path)
            
            stats = {
                "file_path": str(file_path),
                "file_size_bytes": file_path.stat().st_size,
                "row_count": len(df),
                "column_count": len(df.columns),
                "columns": list(df.columns),
                "null_counts": df.isnull().sum().to_dict(),
                "data_types": df.dtypes.astype(str).to_dict()
            }
            
            return stats
            
        except Exception as e:
            logger.error(f"Error getting file stats for {file_path}: {e}")
            return {"error": str(e)}
    
    def merge_lan_and_address_data(self, lan_file: str, address_file: str) -> List[Dict[str, Any]]:
        """
        Merge LAN numbers with address data from separate CSV files
        
        Args:
            lan_file: Path to CSV file containing LAN numbers
            address_file: Path to CSV file containing address data
            
        Returns:
            List of merged address records with LAN numbers
        """
        try:
            # Read LAN numbers
            lan_numbers = self.read_lans_from_csv(lan_file)
            if not lan_numbers:
                logger.error("No LAN numbers found to merge")
                return []
            
            # Read address data
            address_data = self.read_sample_address_data(address_file)
            if not address_data:
                logger.error("No address data found to merge")
                return []
            
            merged_data = []
            
            # If address data already has LAN information, validate it
            if any('LAN' in record or 'lan' in record for record in address_data):
                logger.info("Address data already contains LAN information")
                for record in address_data:
                    if any(key.lower() == 'lan' for key in record.keys()):
                        merged_data.append(record)
            else:
                # Merge address data with LAN numbers
                # Assume each address record corresponds to a LAN number in order
                for i, lan in enumerate(lan_numbers):
                    if i < len(address_data):
                        record = address_data[i].copy()
                        record['LAN'] = lan
                        merged_data.append(record)
                    else:
                        # More LAN numbers than address records
                        merged_data.append({'LAN': lan})
            
            logger.info(f"Merged {len(merged_data)} records from LAN and address data")
            return merged_data
            
        except Exception as e:
            logger.error(f"Error merging LAN and address data: {e}")
            return []