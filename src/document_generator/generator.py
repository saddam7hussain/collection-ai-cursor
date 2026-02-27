import os
from pathlib import Path
from typing import List, Dict, Any, Optional
from datetime import datetime
import logging

from reportlab.lib.pagesizes import letter, A4
from reportlab.platypus import SimpleDocTemplate, Paragraph, Spacer
from reportlab.lib.styles import getSampleStyleSheet, ParagraphStyle
from reportlab.lib.units import inch

from .templates import DocumentTemplates
from ..models.kyc_address import DocumentRegenerationRequest, DocumentRegenerationResponse
from ..kyc_processor.service import KYCAddressService

logger = logging.getLogger(__name__)


class LoanDocumentGenerator:
    """Generates loan documents with KYC address information"""
    
    def __init__(self, output_directory: str = "output/documents"):
        """Initialize document generator"""
        self.output_directory = Path(output_directory)
        self.output_directory.mkdir(parents=True, exist_ok=True)
        self.kyc_service = KYCAddressService()
        self.templates = DocumentTemplates()
    
    def generate_text_document(
        self, 
        template_name: str, 
        lan: str, 
        address_details: str,
        **kwargs
    ) -> str:
        """
        Generate text document using template
        
        Args:
            template_name: Name of the template to use
            lan: Loan Application Number
            address_details: Formatted address details
            **kwargs: Additional template variables
            
        Returns:
            Generated document content as text
        """
        try:
            content = self.templates.render_template(
                template_name=template_name,
                lan=lan,
                address_details=address_details,
                **kwargs
            )
            return content
            
        except Exception as e:
            logger.error(f"Error generating text document: {e}")
            raise
    
    def generate_pdf_document(
        self,
        template_name: str,
        lan: str,
        address_details: str,
        output_filename: Optional[str] = None,
        **kwargs
    ) -> str:
        """
        Generate PDF document using template
        
        Args:
            template_name: Name of the template to use
            lan: Loan Application Number
            address_details: Formatted address details
            output_filename: Custom output filename (optional)
            **kwargs: Additional template variables
            
        Returns:
            Path to generated PDF file
        """
        try:
            # Generate text content
            content = self.generate_text_document(
                template_name=template_name,
                lan=lan,
                address_details=address_details,
                **kwargs
            )
            
            # Create PDF filename
            if output_filename is None:
                timestamp = datetime.now().strftime("%Y%m%d_%H%M%S")
                output_filename = f"{template_name}_{lan}_{timestamp}.pdf"
            
            output_path = self.output_directory / output_filename
            
            # Create PDF document
            doc = SimpleDocTemplate(str(output_path), pagesize=A4)
            
            # Get styles
            styles = getSampleStyleSheet()
            title_style = ParagraphStyle(
                'CustomTitle',
                parent=styles['Heading1'],
                fontSize=16,
                spaceAfter=30,
                alignment=1  # Center alignment
            )
            
            normal_style = styles['Normal']
            normal_style.fontSize = 10
            normal_style.leading = 12
            
            # Build document content
            story = []
            
            # Split content into lines and create paragraphs
            lines = content.split('\n')
            for line in lines:
                if line.strip():  # Skip empty lines
                    if any(header in line.upper() for header in ['LOAN AGREEMENT', 'LOAN STATEMENT', 'NO OBJECTION', 'FORECLOSURE']):
                        # Title lines
                        story.append(Paragraph(line, title_style))
                    else:
                        # Normal content
                        story.append(Paragraph(line, normal_style))
                else:
                    # Add space for empty lines
                    story.append(Spacer(1, 6))
            
            # Build PDF
            doc.build(story)
            
            logger.info(f"Generated PDF document: {output_path}")
            return str(output_path)
            
        except Exception as e:
            logger.error(f"Error generating PDF document: {e}")
            raise
    
    def regenerate_documents_for_lan(
        self,
        lan: str,
        document_types: Optional[List[str]] = None,
        output_format: str = "pdf"
    ) -> DocumentRegenerationResponse:
        """
        Regenerate documents for a specific LAN
        
        Args:
            lan: Loan Application Number
            document_types: List of document types to generate (if None, generate all)
            output_format: Output format ('pdf' or 'text')
            
        Returns:
            DocumentRegenerationResponse with generation status
        """
        try:
            logger.info(f"Starting document regeneration for LAN: {lan}")
            
            # Get KYC address details
            formatted_address = self.kyc_service.get_formatted_address_for_document(lan)
            
            if not formatted_address:
                logger.warning(f"No address found for LAN: {lan}")
                formatted_address = "Address not available in KYC records"
            
            # Determine document types to generate
            if document_types is None:
                document_types = self.templates.get_available_templates()
            
            generated_documents = []
            error_message = None
            status = "success"
            
            try:
                for doc_type in document_types:
                    if output_format.lower() == "pdf":
                        output_file = self.generate_pdf_document(
                            template_name=doc_type,
                            lan=lan,
                            address_details=formatted_address
                        )
                        generated_documents.append(output_file)
                    else:
                        # Generate text document and save to file
                        content = self.generate_text_document(
                            template_name=doc_type,
                            lan=lan,
                            address_details=formatted_address
                        )
                        
                        timestamp = datetime.now().strftime("%Y%m%d_%H%M%S")
                        filename = f"{doc_type}_{lan}_{timestamp}.txt"
                        output_path = self.output_directory / filename
                        
                        with open(output_path, 'w', encoding='utf-8') as f:
                            f.write(content)
                        
                        generated_documents.append(str(output_path))
                
                logger.info(f"Successfully generated {len(generated_documents)} documents for LAN: {lan}")
                
            except Exception as e:
                logger.error(f"Error during document generation for LAN {lan}: {e}")
                status = "failed"
                error_message = str(e)
            
            return DocumentRegenerationResponse(
                lan=lan,
                status=status,
                documents_generated=generated_documents,
                error_message=error_message,
                generated_at=datetime.now()
            )
            
        except Exception as e:
            logger.error(f"Error regenerating documents for LAN {lan}: {e}")
            return DocumentRegenerationResponse(
                lan=lan,
                status="failed",
                documents_generated=[],
                error_message=str(e),
                generated_at=datetime.now()
            )
    
    def regenerate_documents_bulk(
        self,
        request: DocumentRegenerationRequest
    ) -> List[DocumentRegenerationResponse]:
        """
        Regenerate documents for multiple LANs
        
        Args:
            request: DocumentRegenerationRequest containing LANs and options
            
        Returns:
            List of DocumentRegenerationResponse for each LAN
        """
        try:
            logger.info(f"Starting bulk document regeneration for {len(request.lan_numbers)} LANs")
            
            responses = []
            
            for lan in request.lan_numbers:
                response = self.regenerate_documents_for_lan(
                    lan=lan,
                    document_types=request.document_types,
                    output_format="pdf"
                )
                responses.append(response)
            
            successful_generations = sum(1 for r in responses if r.status == "success")
            logger.info(f"Bulk regeneration completed: {successful_generations}/{len(request.lan_numbers)} successful")
            
            return responses
            
        except Exception as e:
            logger.error(f"Error during bulk document regeneration: {e}")
            raise
    
    def get_document_statistics(self) -> Dict[str, Any]:
        """
        Get statistics about generated documents
        
        Returns:
            Dictionary containing document generation statistics
        """
        try:
            if not self.output_directory.exists():
                return {"total_documents": 0, "error": "Output directory does not exist"}
            
            # Count files by type
            pdf_files = list(self.output_directory.glob("*.pdf"))
            txt_files = list(self.output_directory.glob("*.txt"))
            
            # Count by document type
            doc_type_counts = {}
            for template_name in self.templates.get_available_templates():
                pdf_count = len([f for f in pdf_files if f.name.startswith(template_name)])
                txt_count = len([f for f in txt_files if f.name.startswith(template_name)])
                doc_type_counts[template_name] = {"pdf": pdf_count, "txt": txt_count}
            
            return {
                "total_documents": len(pdf_files) + len(txt_files),
                "pdf_documents": len(pdf_files),
                "txt_documents": len(txt_files),
                "by_document_type": doc_type_counts,
                "output_directory": str(self.output_directory),
                "available_templates": self.templates.get_available_templates()
            }
            
        except Exception as e:
            logger.error(f"Error getting document statistics: {e}")
            return {"error": str(e)}