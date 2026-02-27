from jinja2 import Environment, BaseLoader, Template
from typing import Dict, Any
from datetime import datetime


# Document templates
LOAN_AGREEMENT_TEMPLATE = """
LOAN AGREEMENT

Loan Application Number: {{ lan }}
Date: {{ current_date }}

BORROWER ADDRESS:
{{ address_details }}

--------------------------------------------------
This document has been generated automatically.
Generated at: {{ generated_at }}
--------------------------------------------------
"""

LOAN_STATEMENT_TEMPLATE = """
LOAN STATEMENT

Loan Application Number: {{ lan }}
Statement Date: {{ current_date }}

REGISTERED ADDRESS:
{{ address_details }}

Dear Customer,

This is your loan statement for the above loan account.

Address on Record:
{{ address_details }}

--------------------------------------------------
This document has been generated automatically.
Generated at: {{ generated_at }}
--------------------------------------------------
"""

NOC_TEMPLATE = """
NO OBJECTION CERTIFICATE (NOC)

Certificate Number: NOC-{{ lan }}-{{ current_date.replace('-', '') }}
Date: {{ current_date }}

Loan Application Number: {{ lan }}

PROPERTY ADDRESS:
{{ address_details }}

This is to certify that we have no objection to the above mentioned property.

Property Details:
Address: {{ address_details }}

--------------------------------------------------
This document has been generated automatically.
Generated at: {{ generated_at }}
--------------------------------------------------
"""

FORECLOSURE_LETTER_TEMPLATE = """
FORECLOSURE LETTER

Loan Application Number: {{ lan }}
Date: {{ current_date }}

COMMUNICATION ADDRESS:
{{ address_details }}

Dear Customer,

This letter is regarding the foreclosure of your loan account.

Your registered address:
{{ address_details }}

--------------------------------------------------
This document has been generated automatically.
Generated at: {{ generated_at }}
--------------------------------------------------
"""


class DocumentTemplates:
    """Manages document templates for loan document generation"""
    
    TEMPLATES = {
        "loan_agreement": LOAN_AGREEMENT_TEMPLATE,
        "loan_statement": LOAN_STATEMENT_TEMPLATE,
        "noc": NOC_TEMPLATE,
        "foreclosure_letter": FORECLOSURE_LETTER_TEMPLATE
    }
    
    @classmethod
    def get_template(cls, template_name: str) -> Template:
        """Get Jinja2 template by name"""
        if template_name not in cls.TEMPLATES:
            raise ValueError(f"Template '{template_name}' not found")
        
        env = Environment(loader=BaseLoader())
        return env.from_string(cls.TEMPLATES[template_name])
    
    @classmethod
    def get_available_templates(cls) -> list:
        """Get list of available template names"""
        return list(cls.TEMPLATES.keys())
    
    @classmethod
    def render_template(
        cls, 
        template_name: str, 
        lan: str, 
        address_details: str,
        **kwargs
    ) -> str:
        """
        Render template with given data
        
        Args:
            template_name: Name of the template to render
            lan: Loan Application Number
            address_details: Formatted address string
            **kwargs: Additional template variables
            
        Returns:
            Rendered document content
        """
        template = cls.get_template(template_name)
        
        # Default template variables
        template_vars = {
            "lan": lan,
            "address_details": address_details,
            "current_date": datetime.now().strftime("%Y-%m-%d"),
            "generated_at": datetime.now().strftime("%Y-%m-%d %H:%M:%S"),
        }
        
        # Add any additional variables
        template_vars.update(kwargs)
        
        return template.render(**template_vars)