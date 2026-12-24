---
---
// The two lines above make GitHub Pages (Jekyll) fill in the commit it is building.
// Run from a plain local server, this file is not processed and the app shows "local".
window.GT_COMMIT = "{{ site.github.build_revision | slice: 0, 6 }}";
window.GT_COMMIT_FULL = "{{ site.github.build_revision }}";
