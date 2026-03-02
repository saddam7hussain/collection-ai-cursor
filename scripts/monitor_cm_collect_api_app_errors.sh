#!/usr/bin/env bash

# Monitor cm-collect-api-app logs for a given loanBookId.
# Usage:
#   ./scripts/monitor_cm_collect_api_app_errors.sh [loanbook_id] [hours] [include_info]

set -euo pipefail

SERVICE="cm-collect-api-app"
LOG_DIR="/var/log/${SERVICE}"
LOANBOOK_ID="${1:-1766575}"
HOURS="${2:-24}"
INCLUDE_INFO="${3:-false}"
TS="$(date +%Y%m%d_%H%M%S)"
OUT_DIR="/tmp/${SERVICE}_loanbook_${LOANBOOK_ID}_${TS}"

usage() {
  cat <<EOF
Usage: $0 [loanbook_id] [hours] [include_info]

Arguments:
  loanbook_id   LoanBook ID to search (default: 1766575)
  hours         Lookback window in hours (default: 24)
  include_info  true|false include INFO logs (default: false)

Examples:
  $0
  $0 1766575
  $0 1766575 72 true
EOF
}

if [[ "${1:-}" == "-h" || "${1:-}" == "--help" ]]; then
  usage
  exit 0
fi

mkdir -p "$OUT_DIR"

echo "[INFO] Service: $SERVICE"
echo "[INFO] LoanBook ID: $LOANBOOK_ID"
echo "[INFO] Hours: $HOURS"
echo "[INFO] Include INFO logs: $INCLUDE_INFO"
echo "[INFO] Output directory: $OUT_DIR"

if [[ ! -d "$LOG_DIR" ]]; then
  echo "[WARN] Log directory not found: $LOG_DIR"
  echo "[WARN] If logs are remote, run generated commands in your log platform."
  exit 0
fi

PATTERN_FILE="$OUT_DIR/patterns.txt"
cat > "$PATTERN_FILE" <<EOF
loanBookId:${LOANBOOK_ID}
loanBookId: ${LOANBOOK_ID}
"loanBookId":"${LOANBOOK_ID}"
"loanBookId":${LOANBOOK_ID}
loan_book_id:${LOANBOOK_ID}
loan_book_id=${LOANBOOK_ID}
loanBookId.*${LOANBOOK_ID}
${LOANBOOK_ID}
EOF

RESULT_FILE="$OUT_DIR/results.log"
SUMMARY_FILE="$OUT_DIR/summary.txt"

touch "$RESULT_FILE"

# Keep this broad to avoid missing entries in heterogeneous log formats.
if [[ "$INCLUDE_INFO" == "true" ]]; then
  LEVEL_REGEX="(ERROR|WARN|WARNING|EXCEPTION|FATAL|INFO)"
else
  LEVEL_REGEX="(ERROR|WARN|WARNING|EXCEPTION|FATAL)"
fi

# Calculate lookback threshold using GNU date.
THRESHOLD="$(date -d "${HOURS} hours ago" +%s)"

echo "=== cm-collect-api-app loanBook investigation ===" >> "$RESULT_FILE"
echo "Generated at: $(date -Iseconds)" >> "$RESULT_FILE"
echo "LoanBook ID: $LOANBOOK_ID" >> "$RESULT_FILE"
echo "Hours: $HOURS" >> "$RESULT_FILE"
echo "" >> "$RESULT_FILE"

MATCH_COUNT=0
FILES_SCANNED=0

while IFS= read -r file; do
  [[ -z "$file" ]] && continue
  FILES_SCANNED=$((FILES_SCANNED + 1))

  # Skip files older than threshold when mtime is available.
  mtime="$(stat -c %Y "$file" 2>/dev/null || echo 0)"
  if [[ "$mtime" -lt "$THRESHOLD" ]]; then
    continue
  fi

  while IFS= read -r pattern; do
    [[ -z "$pattern" ]] && continue
    # Use rg for speed and line numbers.
    if rg -n -i --glob "*.log*" "$pattern" "$file" >/tmp/loanbook_match_tmp.$$ 2>/dev/null; then
      if rg -n -i "$LEVEL_REGEX" /tmp/loanbook_match_tmp.$$ >/tmp/loanbook_match_level_tmp.$$ 2>/dev/null; then
        {
          echo "--- file: $file | pattern: $pattern ---"
          cat /tmp/loanbook_match_level_tmp.$$
          echo
        } >> "$RESULT_FILE"
        MATCH_COUNT=$((MATCH_COUNT + 1))
      fi
    fi
  done < "$PATTERN_FILE"
done < <(rg --files "$LOG_DIR" --glob "*.log*")

rm -f /tmp/loanbook_match_tmp.$$ /tmp/loanbook_match_level_tmp.$$

{
  echo "Investigation summary"
  echo "====================="
  echo "Service: $SERVICE"
  echo "LoanBook ID: $LOANBOOK_ID"
  echo "Hours scanned: $HOURS"
  echo "Files scanned: $FILES_SCANNED"
  echo "Matched sections: $MATCH_COUNT"
  echo "Results file: $RESULT_FILE"
} > "$SUMMARY_FILE"

cat "$SUMMARY_FILE"

if [[ "$MATCH_COUNT" -eq 0 ]]; then
  echo "[WARN] No matching error/warn sections found for loanBookId $LOANBOOK_ID"
  echo "[WARN] Retry with include_info=true and/or larger hours window."
fi

echo "[INFO] Done."
