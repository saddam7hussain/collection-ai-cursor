#!/usr/bin/env python3
"""
LoanBook Error Log Analyzer
Comprehensive script to analyze logs across microservices for loanBook issues
"""

import re
import argparse
from datetime import datetime, timedelta
from typing import List, Dict, Any

class LoanBookLogAnalyzer:
    
    DEFAULT_SERVICES = [
        'cm-campaign-manager',
        'cm-prod-emr-logs', 
        'cm-campaign-notification-forward-flow',
        'cm-campaign-notification-backward-flow',
        'cm-delivery-service-creator',
        'cm-delivery-service-vendor-backward-flow', 
        'cm-delivery-service-vendor-forward-flow',
        'cm-loanbook-service',
        'cm-collect-api-app'
    ]
    
    LOG_LEVELS = ['ERROR', 'WARN', 'WARNING', 'EXCEPTION', 'FATAL', 'INFO', 'DEBUG', 'TRACE']
    
    def __init__(self, loanbook_id: str, services: List[str] = None):
        self.loanbook_id = loanbook_id
        self.services = services or self.DEFAULT_SERVICES
        self.search_patterns = self._generate_search_patterns()
        
    def _generate_search_patterns(self) -> List[str]:
        """Generate various search patterns for the loanBook ID"""
        patterns = [
            self.loanbook_id,
            f"loanBookId:{self.loanbook_id}",
            f"loanBookId: {self.loanbook_id}",
            f"loan_book_id:{self.loanbook_id}",
            f"loan_book_id: {self.loanbook_id}",
            f"loanId:{self.loanbook_id}",
            f"bookId:{self.loanbook_id}",
            f'"loanBookId":"{self.loanbook_id}"',
            f'"loan_book_id":"{self.loanbook_id}"'
        ]
        return patterns
    
    def analyze_log_line(self, line: str) -> Dict[str, Any]:
        """Analyze a single log line for relevant information"""
        analysis = {
            'timestamp': None,
            'level': None,
            'service': None,
            'message': line,
            'loanbook_matches': [],
            'error_indicators': []
        }
        
        # Extract timestamp
        timestamp_pattern = r'\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}'
        timestamp_match = re.search(timestamp_pattern, line)
        if timestamp_match:
            analysis['timestamp'] = timestamp_match.group()
        
        # Extract log level
        for level in self.LOG_LEVELS:
            if level in line.upper():
                analysis['level'] = level
                break
        
        # Check for loanBook ID patterns
        for pattern in self.search_patterns:
            if pattern in line:
                analysis['loanbook_matches'].append(pattern)
        
        # Check for error indicators
        error_keywords = ['error', 'exception', 'failed', 'failure', 'timeout', 'null', 'invalid']
        for keyword in error_keywords:
            if keyword.lower() in line.lower():
                analysis['error_indicators'].append(keyword)
        
        return analysis
    
    def generate_search_commands(self, days_back: int = 7) -> List[str]:
        """Generate search commands for different log systems"""
        end_date = datetime.now()
        start_date = end_date - timedelta(days=days_back)
        
        commands = []
        
        # Elasticsearch/Kibana queries
        for service in self.services:
            kibana_query = f"""
# Kibana Query for {service}
service:"{service}" AND 
(loanBookId:"{self.loanbook_id}" OR loan_book_id:"{self.loanbook_id}" OR loanId:"{self.loanbook_id}") AND 
@timestamp:[{start_date.isoformat()} TO {end_date.isoformat()}]
"""
            commands.append(kibana_query)
        
        # Grep commands for log files
        for service in self.services:
            grep_cmd = f'grep -r "{self.loanbook_id}" /var/log/{service}/ --include="*.log" -A 5 -B 5'
            commands.append(grep_cmd)
        
        return commands
    
    def generate_investigation_report(self) -> str:
        """Generate a comprehensive investigation report template"""
        report = f"""
# LoanBook ID {self.loanbook_id} - Detailed Investigation Report

## Search Patterns Used
{chr(10).join(f'- {pattern}' for pattern in self.search_patterns)}

## Services Analyzed
{chr(10).join(f'- {service}' for service in self.services)}

## Recommended Search Commands

### 1. Extended Time Range Search
```bash
# Search last 7 days instead of 3
grep -r "{self.loanbook_id}" /var/log/ --include="*.log" -A 10 -B 10 \\
    --after-context=10 --before-context=10 \\
    $(find /var/log -name "*.log" -mtime -7)
```

### 2. Database Queries
```sql
-- Check if loanBookId exists in database
SELECT * FROM loan_books WHERE id = {self.loanbook_id};
SELECT * FROM loan_applications WHERE loan_book_id = {self.loanbook_id};
SELECT * FROM campaigns WHERE loan_book_id = {self.loanbook_id};

-- Check for related records
SELECT * FROM audit_logs WHERE entity_id = '{self.loanbook_id}' 
    ORDER BY created_at DESC LIMIT 100;
```

### 3. Application-Specific Searches
```bash
# Check for business logic errors (might not log as ERROR level)
grep -r "loanBookId.*{self.loanbook_id}" /var/log/ --include="*.log" | \\
    grep -E "(null|invalid|missing|not found|failed)"

# Check INFO level logs that might contain error details
grep -r "{self.loanbook_id}" /var/log/ --include="*.log" | \\
    grep -E "INFO.*error"
```

## Investigation Checklist

### Technical Validation
- [ ] Verify loanBookId format and validity
- [ ] Check if ID exists in primary database
- [ ] Validate against business rules
- [ ] Check for data corruption

### Service Flow Analysis  
- [ ] Trace request flow through microservices
- [ ] Check service-to-service communication logs
- [ ] Verify API gateway logs
- [ ] Check message queue logs (if applicable)

### Environmental Factors
- [ ] Recent deployments around the error time
- [ ] Configuration changes
- [ ] Infrastructure issues
- [ ] Database connectivity problems

### Business Logic Review
- [ ] Campaign eligibility rules
- [ ] Loan book creation process
- [ ] Validation logic
- [ ] Error handling mechanisms

## Findings
_To be filled during investigation_

## Root Cause
_To be determined_

## Resolution Steps
_To be defined based on findings_

Generated on: {datetime.now().isoformat()}
"""
        return report

def main():
    parser = argparse.ArgumentParser(description='Analyze logs for LoanBook ID errors')
    parser.add_argument('loanbook_id', help='LoanBook ID to analyze')
    parser.add_argument('--days', type=int, default=7, help='Number of days to search back')
    parser.add_argument('--report', action='store_true', help='Generate investigation report')
    parser.add_argument(
        '--service',
        action='append',
        help='Limit to specific service(s); repeat flag for multiple values'
    )
    
    args = parser.parse_args()
    
    analyzer = LoanBookLogAnalyzer(args.loanbook_id, services=args.service)
    
    if args.report:
        print(analyzer.generate_investigation_report())
    else:
        commands = analyzer.generate_search_commands(args.days)
        print("Generated search commands:")
        for i, cmd in enumerate(commands, 1):
            print(f"\n{i}. {cmd}")

if __name__ == "__main__":
    main()