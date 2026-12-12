package main

import (
	"archive/zip"
	"bytes"
	_ "embed"
	"io/fs"
	"net/url"
	"path"
	"strings"
)

//go:embed payload.zip
var payload []byte

var appFiles, _ = zip.NewReader(bytes.NewReader(payload), int64(len(payload)))

const assetHost = "ibra-fit-coach.invalid"
const assetOrigin = "https://" + assetHost
const contentPolicy = "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; worker-src 'self' blob:; img-src 'self' blob:; connect-src 'self'; style-src 'self' 'unsafe-inline'; object-src 'none'; base-uri 'none'; form-action 'none'; frame-src 'none'; frame-ancestors 'none'"

type asset struct {
	status int
	mime   string
	body   []byte
}

func originURL(raw string) (*url.URL, bool) {
	u, err := url.Parse(raw)
	return u, err == nil && u.Scheme == "https" && u.Host == assetHost && u.User == nil && u.Opaque == ""
}

func mediaType(filename string) string {
	switch strings.ToLower(path.Ext(filename)) {
	case ".html":
		return "text/html; charset=utf-8"
	case ".js", ".mjs":
		return "text/javascript; charset=utf-8"
	case ".css":
		return "text/css; charset=utf-8"
	case ".txt", ".md":
		return "text/plain; charset=utf-8"
	case ".json", ".map":
		return "application/json"
	case ".webmanifest":
		return "application/manifest+json"
	case ".wasm":
		return "application/wasm"
	case ".png":
		return "image/png"
	case ".svg":
		return "image/svg+xml"
	case ".woff2":
		return "font/woff2"
	default:
		return "application/octet-stream"
	}
}

func getAsset(raw, method string) asset {
	u, ok := originURL(raw)
	if !ok {
		return asset{status: 403}
	}
	if method != "GET" && method != "HEAD" {
		return asset{status: 405}
	}
	name := strings.TrimPrefix(u.Path, "/")
	if name == "" {
		name = "index.html"
	}
	if !fs.ValidPath(name) || strings.Contains(name, "\\") {
		return asset{status: 404}
	}
	if appFiles == nil {
		return asset{status: 500}
	}
	body, err := fs.ReadFile(appFiles, name)
	if err != nil {
		return asset{status: 404}
	}
	if method == "HEAD" {
		body = nil
	}
	return asset{status: 200, mime: mediaType(name), body: body}
}
