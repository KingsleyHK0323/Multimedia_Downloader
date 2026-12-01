"""OpenAI-Codex: verify the identity check used by the weekly Pages job."""

import unittest

import _path  # noqa: F401
from scripts.check_pages_health import check_page


class PagesHealthTests(unittest.TestCase):
    repo = "Multimedia_Downloader"
    mount = '<div id="app"></div>'
    entry = f'<script type="module" src="/{repo}/assets/index-new.js"></script>'

    def test_accepts_a_renamed_site_and_rebuilt_entry(self):
        html = (
            "<title>A new guide title</title>"
            "<SCRIPT crossorigin src='/Multimedia_Downloader/assets/index-Ab12.js?v=2' "
            "TYPE='module'></SCRIPT><div class='shell' id='app'></div>"
        )
        self.assertIsNone(check_page(html, self.repo))

    def test_requires_both_the_app_and_its_entry(self):
        for html in (
            "<title>Multimedia Downloader — project field guide</title>",
            "<h1>404</h1>",
            self.mount,
            self.entry,
            f"<!-- {self.mount}{self.entry} -->",
        ):
            with self.subTest(html=html):
                self.assertIsNotNone(check_page(html, self.repo))

    def test_rejects_foreign_assets_and_non_module_scripts(self):
        for entry in (
            self.entry.replace(self.repo, "Other_Project"),
            self.entry.replace('src="/', 'src="https://example.org/'),
            self.entry.replace('type="module"', "defer"),
            self.entry.replace(".js", ".css"),
        ):
            with self.subTest(entry=entry):
                self.assertIsNotNone(check_page(self.mount + entry, self.repo))
