"""Check that the deployed GitHub Pages document serves the project app."""

from html.parser import HTMLParser
from pathlib import Path
import re
import sys


# OpenAI-Codex: the app mount and bundle path survive copy edits and Vite rebuilds.
class ProjectPage(HTMLParser):
    def __init__(self, repository: str):
        super().__init__()
        pattern = rf"/{re.escape(repository)}/assets/[^/?#\s]+\.js(?:[?#]\S*)?"
        self.entry_path = re.compile(pattern)
        self.has_mount = False
        self.has_entry = False

    def handle_starttag(self, tag, attrs):
        attributes = dict(attrs)
        if tag == "div" and attributes.get("id") == "app":
            self.has_mount = True
        if tag == "script" and (attributes.get("type") or "").lower() == "module":
            if self.entry_path.fullmatch(attributes.get("src") or ""):
                self.has_entry = True


def check_page(html: str, repository: str) -> str | None:
    page = ProjectPage(repository)
    page.feed(html)
    page.close()
    if not page.has_mount:
        return "Pages health check failed: missing the app mount (div#app)."
    if not page.has_entry:
        return (
            f"Pages health check failed: no module script under /{repository}/assets/."
        )
    return None


if __name__ == "__main__":
    html_path, repo_name = sys.argv[1:]
    sys.exit(check_page(Path(html_path).read_text(encoding="utf-8"), repo_name))
