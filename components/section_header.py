"""
Section header — Pattern 1: Eyebrow + Title + Subtitle.
Every section opens with this three-line gate.
"""

from dash import html


def section_header(eyebrow: str, title: str, subtitle: str = ""):
    children = [
        html.P(eyebrow, className="section-eyebrow"),
        html.H2(title, className="section-title"),
    ]
    if subtitle:
        children.append(html.P(subtitle, className="section-subtitle"))
    return html.Div(className="section-header", children=children)
