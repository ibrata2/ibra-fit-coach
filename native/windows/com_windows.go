package main

import (
	"fmt"
	"net/http"
	"runtime"
	"sync/atomic"
	"unsafe"

	"github.com/jchv/go-webview2/pkg/edge"
	"golang.org/x/sys/windows"
)

type eventHandler struct {
	vt   *[4]uintptr
	iid  windows.GUID
	refs atomic.Uint32
}

var navHandler, popupHandler *eventHandler
var unknownGUID = parseGUID("{00000000-0000-0000-C000-000000000046}")

func parseGUID(raw string) windows.GUID {
	g, err := windows.GUIDFromString(raw)
	if err != nil {
		panic(err)
	}
	return g
}
func handlerQuery(p, iid, out uintptr) uintptr {
	if out == 0 || iid == 0 {
		return 0x80004003
	}
	ret := (*uintptr)(unsafe.Pointer(out))
	*ret = 0
	this := (*eventHandler)(unsafe.Pointer(p))
	id := *(*windows.GUID)(unsafe.Pointer(iid))
	if id != unknownGUID && id != this.iid {
		return 0x80004002
	}
	*ret = p
	this.refs.Add(1)
	return 0
}
func handlerAdd(p uintptr) uintptr { return uintptr((*eventHandler)(unsafe.Pointer(p)).refs.Add(1)) }
func handlerRelease(p uintptr) uintptr {
	return uintptr((*eventHandler)(unsafe.Pointer(p)).refs.Add(^uint32(0)))
}
func newHandler(id string, call func(uintptr, uintptr, uintptr) uintptr) *eventHandler {
	h := &eventHandler{iid: parseGUID(id)}
	h.vt = &[4]uintptr{windows.NewCallback(handlerQuery), windows.NewCallback(handlerAdd), windows.NewCallback(handlerRelease), windows.NewCallback(call)}
	h.refs.Store(1)
	return h
}
func hookNavigation(browser *edge.Chromium) error {
	// Slots follow Microsoft's SDK IDL for the original interfaces.
	// ICoreWebView2Controller.get_CoreWebView2 = 25; on ICoreWebView2,
	// add_NavigationStarting = 7, add_FrameNavigationStarting = 17,
	// add_NewWindowRequested = 44.
	var core unsafe.Pointer
	hr := comCall(unsafe.Pointer(browser.GetController()), 25, uintptr(unsafe.Pointer(&core)))
	if failed(hr) || core == nil {
		return fmt.Errorf("could not secure the WebView2 controller (0x%08x)", uint32(hr))
	}
	defer comCall(core, 2)
	navHandler = newHandler("{9ADBE429-F36D-432B-9DDC-F8881FBD76E3}", func(_, _, ptr uintptr) uintptr {
		a := unsafe.Pointer(ptr)
		uri, err := comString(a, 3)
		if _, ok := originURL(uri); err != nil || !ok {
			return comCall(a, 8, 1)
		} // put_Cancel(BOOL)
		return 0
	})
	popupHandler = newHandler("{D4C185FE-C81C-4989-97AF-2D3FA7AB5651}", func(_, _, ptr uintptr) uintptr {
		return comCall(unsafe.Pointer(ptr), 6, 1) // put_Handled(BOOL)
	})
	for _, event := range []struct {
		slot int
		h    *eventHandler
	}{{7, navHandler}, {17, navHandler}, {44, popupHandler}} {
		var token int64
		hr := comCall(core, event.slot, uintptr(unsafe.Pointer(event.h)), uintptr(unsafe.Pointer(&token)))
		if failed(hr) {
			return fmt.Errorf("could not secure WebView2 navigation (0x%08x)", uint32(hr))
		}
	}
	return nil
}
func respond(browser *edge.Chromium, args *edge.ICoreWebView2WebResourceRequestedEventArgs, a asset) error {
	head := "X-Content-Type-Options: nosniff\r\nCache-Control: no-store\r\nReferrer-Policy: no-referrer\r\nContent-Security-Policy: " + contentPolicy + "\r\n"
	if a.mime != "" {
		head += "Content-Type: " + a.mime + "\r\n"
	}
	var stream uintptr
	if len(a.body) != 0 {
		stream, _, _ = shlwapi.NewProc("SHCreateMemStream").Call(uintptr(unsafe.Pointer(&a.body[0])), uintptr(len(a.body)))
		runtime.KeepAlive(a.body)
		if stream == 0 {
			return fmt.Errorf("could not allocate asset stream")
		}
		defer comCall(unsafe.Pointer(stream), 2)
	}
	var response *edge.ICoreWebView2WebResourceResponse
	phrase := windows.StringToUTF16Ptr(http.StatusText(a.status))
	headers := windows.StringToUTF16Ptr(head)
	hr := comCall(unsafe.Pointer(browser.Environment()), 4, stream, uintptr(a.status), uintptr(unsafe.Pointer(phrase)), uintptr(unsafe.Pointer(headers)), uintptr(unsafe.Pointer(&response)))
	runtime.KeepAlive(phrase)
	runtime.KeepAlive(headers)
	if failed(hr) || response == nil {
		return fmt.Errorf("could not create asset response (0x%08x)", uint32(hr))
	}
	defer comCall(unsafe.Pointer(response), 2)
	return args.PutResponse(response)
}
