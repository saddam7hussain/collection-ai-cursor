import unittest
import tempfile
import os
import pandas as pd
from pathlib import Path

from src.kyc_processor.csv_processor import CSVProcessor


class TestCSVProcessor(unittest.TestCase):
    """Test cases for CSV processor functionality"""
    
    def setUp(self):
        """Set up test fixtures"""
        self.processor = CSVProcessor()
        self.test_data_dir = Path("test_data")
        self.test_data_dir.mkdir(exist_ok=True)
    
    def tearDown(self):
        """Clean up test fixtures"""
        # Clean up test files
        if self.test_data_dir.exists():
            for file in self.test_data_dir.glob("*"):
                file.unlink()
            self.test_data_dir.rmdir()
    
    def test_read_lans_from_csv_success(self):
        """Test successful reading of LAN numbers from CSV"""
        # Create test CSV file
        test_file = self.test_data_dir / "test_lans.csv"
        test_data = pd.DataFrame({
            'LAN': ['LA001', 'LA002', 'LA003']
        })
        test_data.to_csv(test_file, index=False)
        
        # Test reading
        lan_numbers = self.processor.read_lans_from_csv(str(test_file))
        
        self.assertEqual(len(lan_numbers), 3)
        self.assertIn('LA001', lan_numbers)
        self.assertIn('LA002', lan_numbers)
        self.assertIn('LA003', lan_numbers)
    
    def test_read_lans_from_nonexistent_file(self):
        """Test reading from non-existent file"""
        lan_numbers = self.processor.read_lans_from_csv("nonexistent_file.csv")
        self.assertEqual(len(lan_numbers), 0)
    
    def test_read_sample_address_data_success(self):
        """Test successful reading of address data"""
        # Create test address CSV
        test_file = self.test_data_dir / "test_addresses.csv"
        test_data = pd.DataFrame({
            'LAN': ['LA001', 'LA002'],
            'flat_no': ['101', 'A-202'],
            'city': ['Bangalore', 'Mumbai'],
            'pincode': ['560001', '400001']
        })
        test_data.to_csv(test_file, index=False)
        
        # Test reading
        address_data = self.processor.read_sample_address_data(str(test_file))
        
        self.assertEqual(len(address_data), 2)
        self.assertEqual(address_data[0]['LAN'], 'LA001')
        self.assertEqual(address_data[1]['city'], 'Mumbai')
    
    def test_export_kyc_addresses_to_csv(self):
        """Test exporting KYC addresses to CSV"""
        # Test data
        addresses = [
            {'LAN': 'LA001', 'city': 'Bangalore', 'pincode': '560001'},
            {'LAN': 'LA002', 'city': 'Mumbai', 'pincode': '400001'}
        ]
        
        # Export to CSV
        output_file = self.test_data_dir / "exported_addresses.csv"
        success = self.processor.export_kyc_addresses_to_csv(addresses, str(output_file))
        
        self.assertTrue(success)
        self.assertTrue(output_file.exists())
        
        # Verify exported data
        df = pd.read_csv(output_file)
        self.assertEqual(len(df), 2)
        self.assertIn('LAN', df.columns)
        self.assertIn('city', df.columns)
    
    def test_validate_csv_structure(self):
        """Test CSV structure validation"""
        # Create test CSV with expected columns
        test_file = self.test_data_dir / "test_structure.csv"
        test_data = pd.DataFrame({
            'LAN': ['LA001'],
            'city': ['Bangalore'],
            'pincode': ['560001']
        })
        test_data.to_csv(test_file, index=False)
        
        # Test validation with matching columns
        is_valid, missing = self.processor.validate_csv_structure(
            str(test_file), 
            ['LAN', 'city', 'pincode']
        )
        self.assertTrue(is_valid)
        self.assertEqual(len(missing), 0)
        
        # Test validation with missing columns
        is_valid, missing = self.processor.validate_csv_structure(
            str(test_file), 
            ['LAN', 'city', 'pincode', 'address']
        )
        self.assertFalse(is_valid)
        self.assertIn('address', missing)
    
    def test_get_file_stats(self):
        """Test getting file statistics"""
        # Create test CSV
        test_file = self.test_data_dir / "test_stats.csv"
        test_data = pd.DataFrame({
            'LAN': ['LA001', 'LA002', None],
            'city': ['Bangalore', 'Mumbai', 'Delhi']
        })
        test_data.to_csv(test_file, index=False)
        
        # Get stats
        stats = self.processor.get_file_stats(str(test_file))
        
        self.assertEqual(stats['row_count'], 3)
        self.assertEqual(stats['column_count'], 2)
        self.assertIn('LAN', stats['columns'])
        self.assertIn('city', stats['columns'])
        self.assertEqual(stats['null_counts']['LAN'], 1)  # One null value
    
    def test_merge_lan_and_address_data(self):
        """Test merging LAN and address data"""
        # Create LAN file
        lan_file = self.test_data_dir / "lans.csv"
        lan_data = pd.DataFrame({'LAN': ['LA001', 'LA002']})
        lan_data.to_csv(lan_file, index=False)
        
        # Create address file
        address_file = self.test_data_dir / "addresses.csv"
        address_data = pd.DataFrame({
            'city': ['Bangalore', 'Mumbai'],
            'pincode': ['560001', '400001']
        })
        address_data.to_csv(address_file, index=False)
        
        # Test merge
        merged_data = self.processor.merge_lan_and_address_data(
            str(lan_file), 
            str(address_file)
        )
        
        self.assertEqual(len(merged_data), 2)
        self.assertEqual(merged_data[0]['LAN'], 'LA001')
        self.assertEqual(merged_data[0]['city'], 'Bangalore')
        self.assertEqual(merged_data[1]['LAN'], 'LA002')
        self.assertEqual(merged_data[1]['city'], 'Mumbai')


if __name__ == '__main__':
    unittest.main()