"""
Convert FBRef scoring data from .docx to .csv.

Usage:
    python "doc_to_csv.py" "Premier league scoring data.docx"                          # auto-names output
    python "doc_to_csv.py" "la liga scoring data.docx" -o la_liga_scoring_data.csv      # custom output name
"""

import sys
import argparse
import os
import pandas as pd
from docx import Document


def extract_text_tables(doc):
    """Extract tab-separated rows from a Word document's paragraphs."""
    data = []
    for para in doc.paragraphs:
        line = para.text.strip()
        if line and "\t" in line:
            parts = line.split("\t")
            data.append(parts)
    return data


def docx_to_csv(docx_path, output_path):
    """Convert a .docx file with tab-separated FBRef data to CSV."""
    doc = Document(docx_path)
    data = extract_text_tables(doc)

    if not data:
        print(f"No tab-separated data found in {docx_path}")
        sys.exit(1)

    # Normalize row lengths
    max_len = max(len(row) for row in data)
    normalized = [
        row + [""] * (max_len - len(row)) if len(row) < max_len else row[:max_len]
        for row in data
    ]

    # First row is headers
    headers = normalized[0]

    # Remove duplicate header rows from the body
    rows = [
        row for row in normalized[1:]
        if row != headers and any(cell.strip() for cell in row)
    ]

    df = pd.DataFrame(rows, columns=headers)
    df.to_csv(output_path, index=False)
    print(f"CSV file saved to: {output_path}")


def auto_output_name(docx_path):
    """Derive a CSV filename from the docx filename (e.g. 'la liga scoring data.docx' -> 'la_liga_scoring_data.csv')."""
    base = os.path.splitext(os.path.basename(docx_path))[0]
    return base.lower().replace(" ", "_") + ".csv"


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Convert FBRef .docx scoring data to CSV.")
    parser.add_argument("docx_file", help="Path to the .docx file to convert.")
    parser.add_argument("-o", "--output", default=None, help="Output CSV path (auto-generated if omitted).")
    args = parser.parse_args()

    output = args.output or auto_output_name(args.docx_file)
    docx_to_csv(args.docx_file, output)
