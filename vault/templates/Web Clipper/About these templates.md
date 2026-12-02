---
type: reference
---

# Web Clipper templates

Templates for **Obsidian Web Clipper**, the official browser extension that saves a web page as a clean Markdown note. They come from Steph Ango's [clipper-templates](https://github.com/kepano/clipper-templates) (MIT license, kept in this folder), changed only to save into `raw/Clippings`.

## Set it up (2 minutes)
1. Install **Obsidian Web Clipper** for your browser from [obsidian.md/clipper](https://obsidian.md/clipper).
2. Open the extension's settings → **Templates** → **Import**, and pick the `.json` files in this folder (`templates/Web Clipper`).
3. On a page, click the extension icon. It picks the matching template on its own and saves the note to `raw/Clippings`.

## The templates
- **arXiv** (`arxiv-clipper.json`)
- **ChatGPT** (`chatgpt-clipper.json`)
- **Goodreads** (`goodreads-clipper.json`)
- **Google Maps** (`google-maps-clipper.json`)
- **IMDb** (`imdb-clipper.json`)
- **IMDb (reference)** (`imdb-reference-clipper.json`)
- **Letterboxd** (`letterboxd-clipper.json`)
- **Product** (`product-clipper.json`)
- **Recipes** (`recipes-clipper.json`)
- **Redfin** (`redfin-clipper.json`)
- **Wikipedia** (`wikipedia-clipper.json`)
- **YouTube** (`youtube-clipper.json`)

Then ask Claude: *"file my clippings"*. It reads what's in `raw/Clippings`, links each page to the class or topic it belongs to, and pulls the useful parts into your notes.
