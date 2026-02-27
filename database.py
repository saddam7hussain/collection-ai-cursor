"""
Database configuration for Credit Mate Allocation System
"""

import os
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from models import Base
from dotenv import load_dotenv

load_dotenv()

# Database configuration
DATABASE_URL = os.getenv(
    "DATABASE_URL", 
    "postgresql://postgres:postgres@localhost:5432/credit_mate_allocation"
)

engine = create_engine(DATABASE_URL)
SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)

def create_tables():
    """Create all database tables"""
    Base.metadata.create_all(bind=engine)

def get_db():
    """Get database session"""
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()

def init_db():
    """Initialize database with sample data for testing"""
    create_tables()
    
    from models import LoanBook, LenderType
    
    db = SessionLocal()
    try:
        # Create sample loan books for different lender types
        sample_loan_books = [
            LoanBook(
                loan_book_id="SMFG_PL_001",
                lender_type=LenderType.SMFG_SUB_LENDER,
                sub_lender="SMFG",
                product_type="Personal Loan",
                is_active=True
            ),
            LoanBook(
                loan_book_id="SME_BL_001", 
                lender_type=LenderType.SME,
                sub_lender="SME Bank",
                product_type="Business Loan",
                is_active=True
            ),
            LoanBook(
                loan_book_id="GENERAL_PL_001",
                lender_type=LenderType.PERSONAL_LOAN,
                product_type="Personal Loan",
                is_active=True
            )
        ]
        
        for loan_book in sample_loan_books:
            existing = db.query(LoanBook).filter(
                LoanBook.loan_book_id == loan_book.loan_book_id
            ).first()
            if not existing:
                db.add(loan_book)
        
        db.commit()
        print("Database initialized with sample loan books")
        
    except Exception as e:
        print(f"Error initializing database: {e}")
        db.rollback()
    finally:
        db.close()

if __name__ == "__main__":
    init_db()