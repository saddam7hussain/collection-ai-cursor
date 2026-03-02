#!/bin/bash

# LoanBook Error Monitoring Script
# Monitors logs across all microservices for loanBook related errors
# Usage: ./monitor_loanbook_errors.sh [loanbook_id] [time_range_hours] [include_info] [service_filter]

set -euo pipefail

# Configuration
SERVICES=(
    "cm-campaign-manager"
    "cm-prod-emr-logs" 
    "cm-campaign-notification-forward-flow"
    "cm-campaign-notification-backward-flow"
    "cm-delivery-service-creator"
    "cm-delivery-service-vendor-backward-flow"
    "cm-delivery-service-vendor-forward-flow"
    "cm-loanbook-service"
    "cm-collect-api-app"
)

LOG_BASE_PATH="/var/log"
TIMESTAMP=$(date +"%Y%m%d_%H%M%S")
OUTPUT_DIR="/tmp/loanbook_monitoring_${TIMESTAMP}"

# Default values
LOANBOOK_ID="${1:-}"
TIME_RANGE_HOURS="${2:-24}"
INCLUDE_INFO_LOGS="${3:-false}"
SERVICE_FILTER="${4:-}"

# Services selected for this run (populated in main)
SERVICES_TO_CHECK=()

# Colors for output
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
NC='\033[0m' # No Color

# Functions
log_info() {
    echo -e "${BLUE}[INFO]${NC} $1"
}

log_warn() {
    echo -e "${YELLOW}[WARN]${NC} $1"
}

log_error() {
    echo -e "${RED}[ERROR]${NC} $1"
}

log_success() {
    echo -e "${GREEN}[SUCCESS]${NC} $1"
}

usage() {
    cat << EOF
Usage: $0 [loanbook_id] [time_range_hours] [include_info] [service_filter]

Parameters:
    loanbook_id        - Specific LoanBook ID to monitor (optional, monitors all if not provided)
    time_range_hours   - Hours to look back (default: 24)
    include_info       - Include INFO level logs (default: false)
    service_filter     - Optional service name filter (e.g., cm-collect-api-app)

Examples:
    $0                           # Monitor all loanBook errors in last 24 hours
    $0 1766575                   # Monitor specific loanBook ID 1766575
    $0 1766575 72               # Monitor loanBook 1766575 for last 72 hours
    $0 1766575 24 true          # Include INFO logs for loanBook 1766575
    $0 1766575 24 true cm-collect-api-app  # Focus on one service

Output: Results saved to $OUTPUT_DIR
EOF
}

# Create output directory
setup_output_dir() {
    mkdir -p "$OUTPUT_DIR"
    log_info "Output directory: $OUTPUT_DIR"
}

# Generate search patterns based on loanbook ID
generate_search_patterns() {
    local id="$1"
    if [[ -n "$id" ]]; then
        echo -e "loanBookId:$id\nloanBookId: $id\nloan_book_id:$id\nloan_book_id: $id\nloanId:$id\n\"loanBookId\":\"$id\"\n$id"
    else
        echo -e "loanBookId\nloan_book_id\nloanId\nloanBook"
    fi
}

# Search logs for a specific service
search_service_logs() {
    local service="$1"
    local patterns="$2"
    local service_log_path="$LOG_BASE_PATH/$service"
    local output_file="$OUTPUT_DIR/${service}_results.log"
    
    log_info "Searching logs for service: $service"
    
    if [[ ! -d "$service_log_path" ]]; then
        log_warn "Log directory not found for service: $service_log_path"
        echo "Log directory not found: $service_log_path" > "$output_file"
        return 1
    fi
    
    # Find log files modified within the time range
    local log_files
    log_files=$(find "$service_log_path" -name "*.log" -mmin "-$((TIME_RANGE_HOURS * 60))" 2>/dev/null || true)
    
    if [[ -z "$log_files" ]]; then
        log_warn "No recent log files found for service: $service"
        echo "No recent log files found" > "$output_file"
        return 1
    fi
    
    # Search for patterns in log files
    local found_results=false
    echo "=== Search Results for $service ===" > "$output_file"
    echo "Search Time Range: Last $TIME_RANGE_HOURS hours" >> "$output_file"
    echo "Log Files Searched: $(echo "$log_files" | wc -l)" >> "$output_file"
    echo "" >> "$output_file"
    
    while IFS= read -r pattern; do
        [[ -z "$pattern" ]] && continue
        
        echo "--- Pattern: $pattern ---" >> "$output_file"

        # Search for context around pattern matches.
        # This avoids brittle grep argument ordering and captures useful lines for triage.
        if echo "$log_files" | xargs -r grep -l -- "$pattern" 2>/dev/null | xargs -r grep -Hn -A 3 -B 3 -- "$pattern" 2>/dev/null >> "$output_file"; then
            found_results=true
        fi
        
        # Include INFO logs if requested
        if [[ "$INCLUDE_INFO_LOGS" == "true" ]]; then
            echo "--- INFO Level Logs ---" >> "$output_file"
            if echo "$log_files" | xargs -r grep -l -- "$pattern" 2>/dev/null | xargs -r grep -Hn -E -A 2 -B 2 "INFO.*$pattern|$pattern.*INFO" 2>/dev/null >> "$output_file"; then
                found_results=true
            fi
        fi
        
        echo "" >> "$output_file"
    done <<< "$patterns"
    
    if [[ "$found_results" == "true" ]]; then
        log_success "Found results for service: $service"
        return 0
    else
        log_warn "No matching logs found for service: $service"
        echo "No matching logs found" >> "$output_file"
        return 1
    fi
}

# Generate summary report
generate_summary() {
    local summary_file="$OUTPUT_DIR/summary_report.txt"
    
    log_info "Generating summary report"
    
    cat << EOF > "$summary_file"
LoanBook Error Monitoring Summary
================================
Generated: $(date)
LoanBook ID: ${LOANBOOK_ID:-"ALL"}
Time Range: Last $TIME_RANGE_HOURS hours
Include INFO Logs: $INCLUDE_INFO_LOGS
Service Filter: ${SERVICE_FILTER:-"ALL"}

Service Results:
EOF

    local services_with_results=0
    local total_services=0
    
    for service in "${SERVICES_TO_CHECK[@]}"; do
        total_services=$((total_services + 1))
        local result_file="$OUTPUT_DIR/${service}_results.log"
        
        if [[ -f "$result_file" ]]; then
            local result_count
            result_count=$(grep -c "ERROR\|WARN\|EXCEPTION\|FATAL" "$result_file" 2>/dev/null || echo "0")
            
            if [[ "$result_count" -gt 0 ]]; then
                echo "[OK] $service: $result_count error/warning entries found" >> "$summary_file"
                services_with_results=$((services_with_results + 1))
            else
                echo "[NO] $service: No error/warning entries found" >> "$summary_file"
            fi
        else
            echo "? $service: Results file not found" >> "$summary_file"
        fi
    done
    
    cat << EOF >> "$summary_file"

Summary Statistics:
- Services checked: $total_services
- Services with results: $services_with_results
- Services without results: $((total_services - services_with_results))

Detailed results available in individual service files.
EOF

    echo ""
    cat "$summary_file"
    log_success "Summary report saved to: $summary_file"
}

# Main execution
main() {
    log_info "Starting LoanBook Error Monitoring"
    log_info "LoanBook ID: ${LOANBOOK_ID:-"ALL"}"
    log_info "Time Range: Last $TIME_RANGE_HOURS hours"
    log_info "Include INFO Logs: $INCLUDE_INFO_LOGS"
    log_info "Service Filter: ${SERVICE_FILTER:-"ALL"}"

    # Select services to scan
    if [[ -n "$SERVICE_FILTER" ]]; then
        for service in "${SERVICES[@]}"; do
            if [[ "$service" == *"$SERVICE_FILTER"* ]]; then
                SERVICES_TO_CHECK+=("$service")
            fi
        done
    else
        SERVICES_TO_CHECK=("${SERVICES[@]}")
    fi

    if [[ "${#SERVICES_TO_CHECK[@]}" -eq 0 ]]; then
        log_error "No services matched filter: $SERVICE_FILTER"
        exit 1
    fi
    
    setup_output_dir
    
    local search_patterns
    search_patterns=$(generate_search_patterns "$LOANBOOK_ID")
    
    log_info "Search patterns generated"
    
    # Search each service
    for service in "${SERVICES_TO_CHECK[@]}"; do
        search_service_logs "$service" "$search_patterns" || true
    done
    
    generate_summary
    
    log_success "Monitoring complete. Results saved to: $OUTPUT_DIR"
}

# Handle command line arguments
if [[ "${1:-}" == "-h" ]] || [[ "${1:-}" == "--help" ]]; then
    usage
    exit 0
fi

# Run main function
main "$@"