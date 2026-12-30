"""Convert the V34 Excel template into the same validated timetable CSV format.

Local/pilot review only. No network, persistence beyond an explicitly requested
output file, formula evaluation, or database access. Real identity mapping is
a separate approval step.
"""
from __future__ import annotations

import argparse
import csv
import datetime as dt
import io
import re
import sys
from pathlib import Path
from zipfile import ZipFile, BadZipFile

from openpyxl import load_workbook
from openpyxl.utils.exceptions import InvalidFileException

HEADERS = ("teacher_code", "teacher_name", "class_code", "class_name",
           "subject_code", "subject_name", "session", "weekday", "period_no",
           "start_time", "end_time")
MAX_COMPRESSED = 8 * 1024 * 1024
MAX_EXPANDED = 40 * 1024 * 1024
MAX_ROWS = 5001
MAX_CSV = 750000


def check_archive(path: Path) -> None:
    if path.suffix.lower() != ".xlsx":
        raise ValueError("Only .xlsx workbooks are accepted (not .xls or .xlsm).")
    if path.stat().st_size > MAX_COMPRESSED:
        raise ValueError("Workbook exceeds 8 MiB.")
    with ZipFile(path) as archive:
        files = archive.infolist()
        if len(files) > 500 or sum(i.file_size for i in files) > MAX_EXPANDED:
            raise ValueError("Workbook exceeds the archive limits.")
        names = [i.filename for i in files]
        if len(names) != len(set(names)) or any(n.startswith("/") or ".." in n.split("/") for n in names):
            raise ValueError("Workbook contains invalid archive paths.")
        if any(re.search(r"vbaProject|externalLinks/|embeddings/", n, re.I) for n in names):
            raise ValueError("Macros, embedded objects and external workbook links are not supported.")
        # openpyxl's XML loader must never receive DTDs or entity declarations.
        for i in files:
            if i.filename.lower().endswith((".xml", ".rels")):
                with archive.open(i) as stream:
                    data = stream.read(MAX_EXPANDED + 1)
                if b"<!DOCTYPE" in data.upper().replace(b"\x00", b"") or b"<!ENTITY" in data.upper().replace(b"\x00", b""):
                    raise ValueError("XML DTDs and entities are not allowed.")


def cell_text(cell, field: str, line: int) -> str:
    value = cell.value
    if cell.data_type == "f" or cell.data_type == "e":
        raise ValueError(f"Row {line}: formulas and Excel error cells are not supported.")
    if value is None:
        return ""
    if field in ("start_time", "end_time") and isinstance(value, dt.time):
        if value.second or value.microsecond:
            raise ValueError(f"Row {line}: time must be to the nearest minute.")
        return value.strftime("%H:%M")
    if field in ("weekday", "period_no") and isinstance(value, int) and not isinstance(value, bool):
        return str(value)
    if isinstance(value, str):
        return value.strip()
    raise ValueError(f"Row {line}: {field} must be text (store codes as text to preserve zeros).")


def convert(path: Path, sheet_name: str = "Jadual") -> str:
    check_archive(path)
    book = load_workbook(path, read_only=True, data_only=False, keep_links=False)
    try:
        if sheet_name not in book.sheetnames:
            raise ValueError(f'Worksheet "{sheet_name}" not found. Please use the template or select a worksheet.')
        sheet = book[sheet_name]
        if (sheet.max_row or 0) > MAX_ROWS or (sheet.max_column or 0) > len(HEADERS):
            raise ValueError("Worksheet dimensions exceed template limits.")
        sheet.reset_dimensions()  # Read actual rows rather than trusting workbook metadata.
        iterator = sheet.iter_rows(max_col=len(HEADERS)+1)
        first = next(iterator, None)
        if first is None:
            raise ValueError("Worksheet is empty.")
        header = tuple(cell.value for cell in first)
        if header[:len(HEADERS)] != HEADERS or header[-1] is not None:
            raise ValueError("Worksheet headers must match the V34 template.")
        output=io.StringIO(newline="")
        writer=csv.writer(output,lineterminator="\n")
        writer.writerow(HEADERS)
        accepted=0
        for line,cells in enumerate(iterator,2):
            if line>MAX_ROWS:
                raise ValueError("Worksheet contains more than 5,000 teaching rows.")
            if not any(c.value is not None for c in cells):
                continue
            if cells[-1].value is not None:
                raise ValueError(f"Row {line}: unexpected extra column.")
            writer.writerow([cell_text(cell,name,line) for cell,name in zip(cells,HEADERS)])
            accepted+=1
            if output.tell()>MAX_CSV:
                raise ValueError("Normalized CSV exceeds the preview limits.")
        if not accepted:
            raise ValueError("No teaching rows were found.")
        result=output.getvalue()
        if len(result.encode("utf-8"))>MAX_CSV:
            raise ValueError("Normalized CSV exceeds the preview limits.")
        return result
    finally:
        book.close()


def main() -> int:
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("workbook",type=Path)
    parser.add_argument("--sheet",default="Jadual")
    parser.add_argument("--output",type=Path,required=True)
    args=parser.parse_args()
    try:
        if args.output.suffix.lower() != ".csv":
            raise ValueError("Output must have a .csv extension.")
        normalized=convert(args.workbook,args.sheet)
        # Never overwrite an input or an existing file.
        with args.output.open("x",encoding="utf-8",newline="") as stream:
            stream.write(normalized)
        print("Excel normalization complete. Run the timetable preview validator; no data published.")
        return 0
    except (OSError,ValueError,BadZipFile,InvalidFileException) as error:
        print("Import rejected:",str(error),file=sys.stderr)
        return 1

if __name__=="__main__":
    raise SystemExit(main())
