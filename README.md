# KYC Address Service for Loan Document Regeneration

A comprehensive API service for managing KYC (Know Your Customer) address data and regenerating loan documents with updated address information.

## Features

- 🏠 **KYC Address Management**: Extract and validate KYC address data from database
- 📊 **CSV Processing**: Import/export address data via CSV files  
- 📄 **Document Generation**: Generate loan documents with KYC address details
- 🔄 **Bulk Operations**: Process multiple LAN numbers simultaneously
- 🚀 **REST API**: Complete FastAPI-based REST API with documentation
- ✅ **Validation**: Comprehensive validation and error handling

## Project Structure

```
kyc-address-loan-documents/
├── src/
│   ├── models/                 # Pydantic data models
│   ├── kyc_processor/         # CSV processing and KYC service
│   ├── database/              # Database connection and queries
│   ├── document_generator/    # Document templates and generation
│   └── api/                   # FastAPI routes and endpoints
├── tests/                     # Unit tests
├── scripts/                   # Utility scripts
├── data/csv/                 # Sample CSV files
├── output/documents/         # Generated documents
├── main.py                   # FastAPI application entry point
├── requirements.txt          # Python dependencies
└── README.md                 # This file
```

## Installation

### 1. Clone the Repository

```bash
git clone <repository-url>
cd kyc-address-loan-documents
```

### 2. Install Dependencies

```bash
pip install -r requirements.txt
```

### 3. Environment Configuration

Copy the example environment file and configure your settings:

```bash
cp .env.example .env
```

Edit `.env` with your database configuration:

```env
DATABASE_URL=postgresql://username:password@localhost:5432/loan_db
DB_HOST=localhost
DB_PORT=5432
DB_NAME=loan_db
DB_USER=username
DB_PASSWORD=password

APP_HOST=0.0.0.0
APP_PORT=8000
DEBUG=True
```

### 4. Validate Setup

Run the validation script to ensure everything is configured correctly:

```bash
python scripts/validate_setup.py
```

## Usage

### Starting the Service

```bash
python main.py
```

The service will start on `http://localhost:8000`

### API Documentation

- **Swagger UI**: http://localhost:8000/docs
- **ReDoc**: http://localhost:8000/redoc

## API Endpoints

### KYC Address Operations

#### Get KYC Addresses
```http
POST /api/v1/kyc/addresses
Content-Type: application/json

{
  "lan_numbers": ["LA001234567890", "LA001234567891"]
}
```

#### Upload CSV for KYC Processing
```http
POST /api/v1/kyc/addresses/csv
Content-Type: multipart/form-data

file: [CSV file with LAN numbers]
```

#### Export KYC Addresses
```http
POST /api/v1/kyc/addresses/export
Content-Type: application/json

{
  "lan_numbers": ["LA001234567890", "LA001234567891"]
}
```

#### Validate LAN Numbers
```http
POST /api/v1/kyc/validate
Content-Type: application/json

{
  "lan_numbers": ["LA001234567890", "LA001234567891"]
}
```

### Document Generation

#### Regenerate Loan Documents
```http
POST /api/v1/documents/regenerate
Content-Type: application/json

{
  "lan_numbers": ["LA001234567890", "LA001234567891"],
  "document_types": ["loan_agreement", "noc"],
  "include_address_details": true
}
```

#### Get Available Templates
```http
GET /api/v1/documents/templates
```

#### Generate Single Document
```http
POST /api/v1/documents/generate/{lan}?document_type=loan_agreement&output_format=pdf
```

#### Download Generated Document
```http
GET /api/v1/documents/download/{filename}
```

### CSV Operations

#### Merge CSV Files
```http
POST /api/v1/csv/merge
Content-Type: multipart/form-data

lan_file: [CSV file with LAN numbers]
address_file: [CSV file with address data]
```

## Database Schema

The service expects the following database structure:

### `loan_book` Table
```sql
CREATE TABLE loan_book (
    id SERIAL PRIMARY KEY,
    application_no VARCHAR(255) UNIQUE NOT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);
```

### `loan_book_contact_info` Table
```sql
CREATE TABLE loan_book_contact_info (
    id SERIAL PRIMARY KEY,
    loan_book_id INTEGER REFERENCES loan_book(id),
    address_type VARCHAR(50) NOT NULL,
    flat_no VARCHAR(255),
    building VARCHAR(255),
    street_address VARCHAR(255),
    area VARCHAR(255),
    landmark VARCHAR(255),
    city VARCHAR(255),
    lender_state_id VARCHAR(10),
    pincode VARCHAR(10),
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);
```

## Document Templates

The service includes the following document templates:

- **loan_agreement**: Standard loan agreement document
- **loan_statement**: Customer loan statement
- **noc**: No Objection Certificate
- **foreclosure_letter**: Loan foreclosure communication

All templates automatically include KYC address details and generation metadata.

## CSV File Formats

### LAN Numbers CSV
```csv
LAN
LA001234567890
LA001234567891
LA001234567892
```

### Address Data CSV
```csv
LAN,flat_no,building,street_address,area,landmark,city,lender_state_id,pincode
LA001234567890,101,Sunshine Apartments,MG Road,Koramangala,Near Forum Mall,Bangalore,KA,560095
LA001234567891,A-202,Green Valley Complex,Ring Road,Whitefield,Opposite Phoenix Mall,Bangalore,KA,560066
```

## Testing

Run the test suite:

```bash
python -m unittest discover tests/
```

Run specific test:

```bash
python -m unittest tests.test_csv_processor
```

## Key Features in Detail

### KYC Address Extraction

The service uses the following SQL query to extract KYC address data:

```sql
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
WHERE l.application_no IN ('LAN1', 'LAN2', ...)
AND c.address_type = 'KYC'
ORDER BY l.application_no;
```

### Document Generation Process

1. **Address Retrieval**: Fetch KYC address for given LAN numbers
2. **Template Selection**: Choose appropriate document template
3. **Content Generation**: Render template with address data
4. **Format Output**: Generate PDF or text document
5. **File Storage**: Save to output directory with metadata

### CSV Processing Features

- **Flexible Column Detection**: Automatically detects LAN column names
- **Data Validation**: Validates CSV structure and content
- **Merge Operations**: Combines LAN and address data from separate files
- **Export Capabilities**: Exports processed data to CSV format
- **Statistics Generation**: Provides detailed file statistics

## Error Handling

The service includes comprehensive error handling:

- **Database Errors**: Connection failures, query errors
- **Validation Errors**: Invalid LAN numbers, malformed data  
- **File Errors**: Missing files, corrupted CSV data
- **Generation Errors**: Template rendering failures, PDF creation issues

All errors are logged with detailed information for debugging.

## Security Considerations

- **Input Validation**: All inputs are validated using Pydantic models
- **SQL Injection Prevention**: Uses parameterized queries
- **File Upload Security**: Validates file types and content
- **Error Information**: Sanitized error responses to prevent information leakage

## Performance Optimization

- **Batch Processing**: Efficient bulk operations for multiple LANs
- **Database Connection Pooling**: Managed database connections
- **Async Operations**: FastAPI async support for better concurrency
- **File Streaming**: Efficient file upload/download handling

## Deployment

### Docker Deployment (Optional)

Create a `Dockerfile`:

```dockerfile
FROM python:3.9-slim

WORKDIR /app
COPY requirements.txt .
RUN pip install -r requirements.txt

COPY . .
EXPOSE 8000

CMD ["python", "main.py"]
```

### Environment Variables for Production

```env
DATABASE_URL=postgresql://prod_user:secure_password@db_host:5432/prod_loan_db
APP_HOST=0.0.0.0
APP_PORT=8000
DEBUG=False
```

## Contributing

1. Fork the repository
2. Create a feature branch
3. Make your changes
4. Add tests for new functionality
5. Run validation: `python scripts/validate_setup.py`
6. Submit a pull request

## Support

For issues and questions:

1. Check the API documentation at `/docs`
2. Run validation script: `python scripts/validate_setup.py`
3. Review logs for detailed error information
4. Ensure database connectivity and schema is correct

## License

This project is licensed under the MIT License - see the LICENSE file for details.