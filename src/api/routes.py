from fastapi import APIRouter, HTTPException, UploadFile, File, Depends
from fastapi.responses import FileResponse
from typing import List, Dict, Any, Optional
import tempfile
import os
from pathlib import Path
import logging

from ..models.kyc_address import (
    KYCAddressRequest,
    KYCAddressResponse,
    DocumentRegenerationRequest,
    DocumentRegenerationResponse
)
from ..kyc_processor.service import KYCAddressService
from ..document_generator.generator import LoanDocumentGenerator

logger = logging.getLogger(__name__)

router = APIRouter()

# Dependency to get services
def get_kyc_service():
    return KYCAddressService()

def get_document_generator():
    return LoanDocumentGenerator()


@router.get("/health")
async def health_check():
    """Health check endpoint"""
    return {"status": "healthy", "service": "KYC Address Service"}


@router.post("/kyc/addresses", response_model=KYCAddressResponse)
async def get_kyc_addresses(
    request: KYCAddressRequest,
    service: KYCAddressService = Depends(get_kyc_service)
):
    """
    Get KYC addresses for given LAN numbers
    
    Args:
        request: KYCAddressRequest containing list of LAN numbers
        
    Returns:
        KYCAddressResponse with address data
    """
    try:
        if not request.lan_numbers:
            raise HTTPException(status_code=400, detail="LAN numbers list cannot be empty")
        
        logger.info(f"Processing KYC address request for {len(request.lan_numbers)} LANs")
        
        response = service.get_kyc_addresses_by_lans(request.lan_numbers)
        return response
        
    except Exception as e:
        logger.error(f"Error processing KYC address request: {e}")
        raise HTTPException(status_code=500, detail=str(e))


@router.post("/kyc/addresses/csv")
async def get_kyc_addresses_from_csv(
    file: UploadFile = File(...),
    service: KYCAddressService = Depends(get_kyc_service)
):
    """
    Get KYC addresses from uploaded CSV file containing LAN numbers
    
    Args:
        file: Uploaded CSV file containing LAN numbers
        
    Returns:
        KYCAddressResponse with address data
    """
    try:
        if not file.filename.endswith('.csv'):
            raise HTTPException(status_code=400, detail="File must be a CSV file")
        
        # Save uploaded file temporarily
        with tempfile.NamedTemporaryFile(delete=False, suffix='.csv') as tmp_file:
            content = await file.read()
            tmp_file.write(content)
            tmp_file_path = tmp_file.name
        
        try:
            logger.info(f"Processing KYC addresses from uploaded CSV: {file.filename}")
            response = service.get_kyc_addresses_from_csv(tmp_file_path)
            return response
            
        finally:
            # Clean up temporary file
            os.unlink(tmp_file_path)
            
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"Error processing CSV file: {e}")
        raise HTTPException(status_code=500, detail=str(e))


@router.post("/kyc/addresses/export")
async def export_kyc_addresses(
    request: KYCAddressRequest,
    service: KYCAddressService = Depends(get_kyc_service)
):
    """
    Export KYC addresses to CSV file for download
    
    Args:
        request: KYCAddressRequest containing list of LAN numbers
        
    Returns:
        CSV file download
    """
    try:
        if not request.lan_numbers:
            raise HTTPException(status_code=400, detail="LAN numbers list cannot be empty")
        
        # Create temporary file for export
        with tempfile.NamedTemporaryFile(delete=False, suffix='.csv') as tmp_file:
            export_result = service.export_kyc_addresses_to_csv(
                request.lan_numbers,
                tmp_file.name
            )
            
            if not export_result["success"]:
                raise HTTPException(status_code=500, detail="Failed to export addresses")
            
            logger.info(f"Exported {export_result['total_addresses']} addresses to CSV")
            
            return FileResponse(
                path=tmp_file.name,
                filename=f"kyc_addresses_{len(request.lan_numbers)}_records.csv",
                media_type="text/csv"
            )
            
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"Error exporting addresses: {e}")
        raise HTTPException(status_code=500, detail=str(e))


@router.post("/kyc/validate")
async def validate_lan_numbers(
    request: KYCAddressRequest,
    service: KYCAddressService = Depends(get_kyc_service)
):
    """
    Validate if given LAN numbers exist in the database
    
    Args:
        request: KYCAddressRequest containing list of LAN numbers
        
    Returns:
        Validation results
    """
    try:
        if not request.lan_numbers:
            raise HTTPException(status_code=400, detail="LAN numbers list cannot be empty")
        
        logger.info(f"Validating {len(request.lan_numbers)} LAN numbers")
        
        validation_result = service.validate_lan_numbers(request.lan_numbers)
        return validation_result
        
    except Exception as e:
        logger.error(f"Error validating LAN numbers: {e}")
        raise HTTPException(status_code=500, detail=str(e))


@router.post("/documents/regenerate", response_model=List[DocumentRegenerationResponse])
async def regenerate_loan_documents(
    request: DocumentRegenerationRequest,
    generator: LoanDocumentGenerator = Depends(get_document_generator)
):
    """
    Regenerate loan documents for given LAN numbers with KYC address details
    
    Args:
        request: DocumentRegenerationRequest containing LAN numbers and options
        
    Returns:
        List of DocumentRegenerationResponse for each LAN
    """
    try:
        if not request.lan_numbers:
            raise HTTPException(status_code=400, detail="LAN numbers list cannot be empty")
        
        logger.info(f"Starting document regeneration for {len(request.lan_numbers)} LANs")
        
        responses = generator.regenerate_documents_bulk(request)
        
        successful_count = sum(1 for r in responses if r.status == "success")
        logger.info(f"Document regeneration completed: {successful_count}/{len(responses)} successful")
        
        return responses
        
    except Exception as e:
        logger.error(f"Error regenerating documents: {e}")
        raise HTTPException(status_code=500, detail=str(e))


@router.get("/documents/templates")
async def get_available_templates(
    generator: LoanDocumentGenerator = Depends(get_document_generator)
):
    """
    Get list of available document templates
    
    Returns:
        List of available document template names
    """
    try:
        templates = generator.templates.get_available_templates()
        return {"templates": templates, "total_count": len(templates)}
        
    except Exception as e:
        logger.error(f"Error getting templates: {e}")
        raise HTTPException(status_code=500, detail=str(e))


@router.post("/documents/generate/{lan}")
async def generate_document_for_lan(
    lan: str,
    document_type: str,
    output_format: str = "pdf",
    generator: LoanDocumentGenerator = Depends(get_document_generator)
):
    """
    Generate a specific document for a single LAN
    
    Args:
        lan: Loan Application Number
        document_type: Type of document to generate
        output_format: Output format (pdf or text)
        
    Returns:
        Document generation response
    """
    try:
        available_templates = generator.templates.get_available_templates()
        if document_type not in available_templates:
            raise HTTPException(
                status_code=400, 
                detail=f"Invalid document type. Available types: {available_templates}"
            )
        
        logger.info(f"Generating {document_type} document for LAN: {lan}")
        
        response = generator.regenerate_documents_for_lan(
            lan=lan,
            document_types=[document_type],
            output_format=output_format
        )
        
        return response
        
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"Error generating document for LAN {lan}: {e}")
        raise HTTPException(status_code=500, detail=str(e))


@router.get("/documents/download/{filename}")
async def download_document(filename: str):
    """
    Download a generated document
    
    Args:
        filename: Name of the document file to download
        
    Returns:
        File download response
    """
    try:
        output_dir = Path("output/documents")
        file_path = output_dir / filename
        
        if not file_path.exists():
            raise HTTPException(status_code=404, detail="Document not found")
        
        # Determine media type based on file extension
        media_type = "application/pdf" if filename.endswith('.pdf') else "text/plain"
        
        return FileResponse(
            path=str(file_path),
            filename=filename,
            media_type=media_type
        )
        
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"Error downloading document {filename}: {e}")
        raise HTTPException(status_code=500, detail=str(e))


@router.get("/documents/stats")
async def get_document_statistics(
    generator: LoanDocumentGenerator = Depends(get_document_generator)
):
    """
    Get statistics about generated documents
    
    Returns:
        Document generation statistics
    """
    try:
        stats = generator.get_document_statistics()
        return stats
        
    except Exception as e:
        logger.error(f"Error getting document statistics: {e}")
        raise HTTPException(status_code=500, detail=str(e))


@router.post("/csv/merge")
async def merge_csv_files(
    lan_file: UploadFile = File(..., description="CSV file containing LAN numbers"),
    address_file: UploadFile = File(..., description="CSV file containing address data"),
    service: KYCAddressService = Depends(get_kyc_service)
):
    """
    Merge two CSV files (LANs and addresses) and return combined data
    
    Args:
        lan_file: CSV file containing LAN numbers
        address_file: CSV file containing address data
        
    Returns:
        Merged data with validation results
    """
    try:
        # Validate file types
        if not lan_file.filename.endswith('.csv') or not address_file.filename.endswith('.csv'):
            raise HTTPException(status_code=400, detail="Both files must be CSV files")
        
        # Save uploaded files temporarily
        with tempfile.NamedTemporaryFile(delete=False, suffix='.csv') as tmp_lan_file:
            lan_content = await lan_file.read()
            tmp_lan_file.write(lan_content)
            tmp_lan_file_path = tmp_lan_file.name
        
        with tempfile.NamedTemporaryFile(delete=False, suffix='.csv') as tmp_address_file:
            address_content = await address_file.read()
            tmp_address_file.write(address_content)
            tmp_address_file_path = tmp_address_file.name
        
        try:
            logger.info(f"Merging CSV files: {lan_file.filename} and {address_file.filename}")
            
            result = service.merge_csv_files_and_get_addresses(
                tmp_lan_file_path,
                tmp_address_file_path
            )
            
            return result
            
        finally:
            # Clean up temporary files
            os.unlink(tmp_lan_file_path)
            os.unlink(tmp_address_file_path)
            
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"Error merging CSV files: {e}")
        raise HTTPException(status_code=500, detail=str(e))