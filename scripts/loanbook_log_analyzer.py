#!/usr/bin/env python3
"""
Generate actionable search commands and report templates
for loanBookId-related incidents.
"""

from __future__ import annotations

import argparse
from dataclasses import dataclass
from datetime import datetime, timezone
from typing import List


@dataclass
class InvestigationContext:
    loanbook_id: str
    service: str
    days: int


class LoanBookLogAnalyzer:
    def __init__(self, ctx: InvestigationContext) -> None:
        self.ctx = ctx

    def patterns(self) -> List[str]:
        loanbook_id = self.ctx.loanbook_id
        return [
            f"loanBookId:{loanbook_id}",
            f"loanBookId: {loanbook_id}",
            f"\"loanBookId\":\"{loanbook_id}\"",
            f"\"loanBookId\":{loanbook_id}",
            f"loan_book_id:{loanbook_id}",
            f"loan_book_id={loanbook_id}",
            f"loanBookId.*{loanbook_id}",
            loanbook_id,
        ]

    def regex_union(self) -> str:
        escaped = [p.replace('"', '\\"') for p in self.patterns()]
        return "|".join(escaped)

    def rg_commands(self) -> List[str]:
        service = self.ctx.service
        days = self.ctx.days
        regex = self.regex_union()
        return [
            (
                "rg -n -i "
                f"\"{regex}\" "
                f"/var/log/{service} "
                "--glob \"*.log\""
            ),
            (
                "rg -n -i "
                f"\"(error|warn|exception|fatal).*(loanBookId|loan_book_id|{self.ctx.loanbook_id})\" "
                f"/var/log/{service} "
                "--glob \"*.log\""
            ),
            (
                "# Time-bound filtering depends on your log format; "
                f"use the monitor script for last-{days}-day filtering."
            ),
        ]

    def kibana_query(self) -> str:
        loanbook_id = self.ctx.loanbook_id
        service = self.ctx.service
        return (
            f'service.name:"{service}" AND '
            f'(loanBookId:{loanbook_id} OR loan_book_id:{loanbook_id} '
            f'OR message:*{loanbook_id}*)'
        )

    def sql_snippets(self) -> List[str]:
        loanbook_id = self.ctx.loanbook_id
        return [
            (
                "-- Core existence/status check\n"
                "SELECT id, status, updated_at\n"
                "FROM loan_books\n"
                f"WHERE id::text = '{loanbook_id}';"
            ),
            (
                "-- Collection workflow references\n"
                "SELECT *\n"
                "FROM collection_cases\n"
                f"WHERE loan_book_id::text = '{loanbook_id}'\n"
                "ORDER BY updated_at DESC\n"
                "LIMIT 100;"
            ),
            (
                "-- Error logs persisted in DB (if available)\n"
                "SELECT service_name, error_level, error_code, message, created_at\n"
                "FROM service_error_logs\n"
                f"WHERE service_name = '{self.ctx.service}'\n"
                f"  AND (entity_id::text = '{loanbook_id}' OR message ILIKE '%{loanbook_id}%')\n"
                "ORDER BY created_at DESC\n"
                "LIMIT 200;"
            ),
        ]

    def report(self) -> str:
        timestamp = datetime.now(timezone.utc).isoformat()
        lines = [
            f"# Investigation report - loanBookId {self.ctx.loanbook_id}",
            "",
            f"- Generated at (UTC): {timestamp}",
            f"- Service: {self.ctx.service}",
            f"- Time window: last {self.ctx.days} day(s)",
            "",
            "## Search patterns",
        ]
        lines.extend([f"- `{pattern}`" for pattern in self.patterns()])
        lines.extend(
            [
                "",
                "## Ripgrep commands",
                *[f"```bash\n{cmd}\n```" for cmd in self.rg_commands()],
                "",
                "## Kibana/Elastic query",
                f"```text\n{self.kibana_query()}\n```",
                "",
                "## SQL checklist",
            ]
        )
        for snippet in self.sql_snippets():
            lines.append(f"```sql\n{snippet}\n```")
        lines.extend(
            [
                "",
                "## Investigation notes",
                "- [ ] First occurrence timestamp",
                "- [ ] Last occurrence timestamp",
                "- [ ] Correlation IDs captured",
                "- [ ] Root cause validated",
                "- [ ] Fix and rollback plan prepared",
            ]
        )
        return "\n".join(lines)


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="Generate investigation commands for a loanBookId incident."
    )
    parser.add_argument(
        "loanbook_id",
        nargs="?",
        default="1766575",
        help="LoanBook ID to investigate (default: 1766575)",
    )
    parser.add_argument(
        "--service",
        default="cm-collect-api-app",
        help="Service name (default: cm-collect-api-app)",
    )
    parser.add_argument(
        "--days",
        type=int,
        default=7,
        help="Time range in days for investigation (default: 7)",
    )
    parser.add_argument(
        "--report",
        action="store_true",
        help="Print full markdown report (default prints commands only)",
    )
    return parser.parse_args()


def main() -> None:
    args = parse_args()
    ctx = InvestigationContext(
        loanbook_id=str(args.loanbook_id),
        service=args.service,
        days=args.days,
    )
    analyzer = LoanBookLogAnalyzer(ctx)

    if args.report:
        print(analyzer.report())
        return

    print("Generated search patterns:")
    for p in analyzer.patterns():
        print(f"- {p}")

    print("\nGenerated commands:")
    for cmd in analyzer.rg_commands():
        print(cmd)

    print("\nKibana query:")
    print(analyzer.kibana_query())


if __name__ == "__main__":
    main()
