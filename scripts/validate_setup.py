#!/usr/bin/env python3
"""
Validation script for KYC Address Service setup
This script validates the installation and basic functionality
"""

import sys
import os
import importlib
import pandas as pd
from pathlib import Path

# Add src to path for imports
sys.path.append(str(Path(__file__).parent.parent / "src"))

def check_dependencies():
    """Check if all required dependencies are installed"""
    print("🔍 Checking dependencies...")
    
    required_packages = [
        'pandas', 'sqlalchemy', 'psycopg2', 'fastapi', 
        'uvicorn', 'pydantic', 'python-dotenv', 'openpyxl', 
        'jinja2', 'reportlab'
    ]
    
    missing_packages = []
    
    for package in required_packages:
        try:
            # Handle package name variations
            import_name = package
            if package == 'psycopg2':
                import_name = 'psycopg2'
            elif package == 'python-dotenv':
                import_name = 'dotenv'
            
            importlib.import_module(import_name)
            print(f"  ✅ {package}")
        except ImportError:
            print(f"  ❌ {package} - NOT FOUND")
            missing_packages.append(package)
    
    if missing_packages:
        print(f"\n❌ Missing packages: {', '.join(missing_packages)}")
        print("Install them with: pip install -r requirements.txt")
        return False
    else:
        print("✅ All dependencies are installed!")
        return True

def check_project_structure():
    """Check if project structure is correct"""
    print("\n🏗️  Checking project structure...")
    
    required_dirs = [
        "src/models",
        "src/kyc_processor", 
        "src/database",
        "src/document_generator",
        "src/api",
        "tests",
        "data/csv",
        "output/documents"
    ]
    
    required_files = [
        "main.py",
        "requirements.txt",
        ".env.example",
        "src/models/kyc_address.py",
        "src/kyc_processor/csv_processor.py",
        "src/kyc_processor/service.py",
        "src/database/connection.py",
        "src/document_generator/templates.py",
        "src/document_generator/generator.py",
        "src/api/routes.py"
    ]
    
    project_root = Path(__file__).parent.parent
    
    # Check directories
    for dir_path in required_dirs:
        full_path = project_root / dir_path
        if full_path.exists():
            print(f"  ✅ {dir_path}/")
        else:
            print(f"  ❌ {dir_path}/ - NOT FOUND")
            full_path.mkdir(parents=True, exist_ok=True)
            print(f"  📁 Created {dir_path}/")
    
    # Check files
    missing_files = []
    for file_path in required_files:
        full_path = project_root / file_path
        if full_path.exists():
            print(f"  ✅ {file_path}")
        else:
            print(f"  ❌ {file_path} - NOT FOUND")
            missing_files.append(file_path)
    
    if missing_files:
        print(f"\n❌ Missing files: {missing_files}")
        return False
    else:
        print("✅ Project structure is correct!")
        return True

def check_models():
    """Check if models can be imported and work correctly"""
    print("\n📋 Checking models...")
    
    try:
        from models.kyc_address import KYCAddress, KYCAddressRequest, KYCAddressResponse
        
        # Test KYCAddress model
        address = KYCAddress(
            lan="TEST001",
            city="Test City",
            pincode="123456"
        )
        
        formatted = address.get_formatted_address()
        assert "Test City" in formatted
        assert "123456" in formatted
        
        print("  ✅ KYCAddress model works correctly")
        
        # Test request/response models
        request = KYCAddressRequest(lan_numbers=["TEST001", "TEST002"])
        assert len(request.lan_numbers) == 2
        
        print("  ✅ Request/Response models work correctly")
        
        return True
        
    except Exception as e:
        print(f"  ❌ Model validation failed: {e}")
        return False

def check_csv_processor():
    """Check if CSV processor works correctly"""
    print("\n📊 Checking CSV processor...")
    
    try:
        from kyc_processor.csv_processor import CSVProcessor
        
        processor = CSVProcessor("data/csv")
        
        # Test with sample data
        sample_data_path = Path(__file__).parent.parent / "data" / "csv" / "Sample_Address.csv"
        
        if sample_data_path.exists():
            # Test reading address data
            address_data = processor.read_sample_address_data(str(sample_data_path))
            
            if address_data and len(address_data) > 0:
                print(f"  ✅ Successfully read {len(address_data)} address records")
            else:
                print("  ⚠️  No address data found in sample file")
            
            # Test file stats
            stats = processor.get_file_stats(str(sample_data_path))
            if 'row_count' in stats:
                print(f"  ✅ File stats: {stats['row_count']} rows, {stats['column_count']} columns")
            
            print("  ✅ CSV processor works correctly")
            return True
        else:
            print("  ⚠️  Sample CSV file not found, but processor can be imported")
            return True
            
    except Exception as e:
        print(f"  ❌ CSV processor validation failed: {e}")
        return False

def check_document_templates():
    """Check if document templates work correctly"""
    print("\n📄 Checking document templates...")
    
    try:
        from document_generator.templates import DocumentTemplates
        
        # Check available templates
        templates = DocumentTemplates.get_available_templates()
        print(f"  ✅ Available templates: {', '.join(templates)}")
        
        # Test rendering a template
        content = DocumentTemplates.render_template(
            template_name="loan_agreement",
            lan="TEST001",
            address_details="Test Address, Test City, 123456"
        )
        
        assert "TEST001" in content
        assert "Test Address" in content
        
        print("  ✅ Template rendering works correctly")
        return True
        
    except Exception as e:
        print(f"  ❌ Document template validation failed: {e}")
        return False

def run_basic_functionality_tests():
    """Run basic functionality tests"""
    print("\n🧪 Running basic functionality tests...")
    
    try:
        # Test data directory creation
        data_dir = Path("data/csv")
        data_dir.mkdir(parents=True, exist_ok=True)
        
        output_dir = Path("output/documents")
        output_dir.mkdir(parents=True, exist_ok=True)
        
        print("  ✅ Directory creation works")
        
        # Test CSV creation
        test_data = pd.DataFrame({
            'LAN': ['TEST001', 'TEST002'],
            'city': ['TestCity1', 'TestCity2'],
            'pincode': ['111111', '222222']
        })
        
        test_file = data_dir / "validation_test.csv"
        test_data.to_csv(test_file, index=False)
        
        if test_file.exists():
            print("  ✅ CSV file creation works")
            
            # Clean up test file
            test_file.unlink()
        
        return True
        
    except Exception as e:
        print(f"  ❌ Basic functionality test failed: {e}")
        return False

def main():
    """Main validation function"""
    print("🚀 KYC Address Service - Setup Validation")
    print("=" * 50)
    
    checks = [
        ("Dependencies", check_dependencies),
        ("Project Structure", check_project_structure),
        ("Models", check_models),
        ("CSV Processor", check_csv_processor),
        ("Document Templates", check_document_templates),
        ("Basic Functionality", run_basic_functionality_tests)
    ]
    
    passed = 0
    total = len(checks)
    
    for check_name, check_func in checks:
        try:
            if check_func():
                passed += 1
        except Exception as e:
            print(f"  ❌ {check_name} validation failed with error: {e}")
    
    print(f"\n📊 Validation Results: {passed}/{total} checks passed")
    
    if passed == total:
        print("🎉 All validations passed! Your setup is ready.")
        print("\n📝 Next steps:")
        print("1. Copy .env.example to .env and configure database settings")
        print("2. Run: python main.py")
        print("3. Visit http://localhost:8000/docs for API documentation")
        return True
    else:
        print("❌ Some validations failed. Please fix the issues above.")
        return False

if __name__ == "__main__":
    success = main()
    sys.exit(0 if success else 1)