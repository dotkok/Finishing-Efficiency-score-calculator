"""
Per-source adapters for the FES data pipeline.
==============================================
Each module turns one source into plain season rows. merge_sources.py
decides, field by field, which source a published number comes from, and
records that choice. Collection follows the policy adopted on 2026-11-23
(docs/fes-revamp-plan.md, section 9.1): only where a source's terms allow,
never past a bot check, credited.

  derive      the derived columns (90s, G/Sh, np:G-xG ...), ONE definition
  names       name and squad normalisation + FBref -> Understat squad aliases
  fbref_csv   FBref "Export Data -> Get table as CSV" files, exported by hand
"""
