package main

import (
	"fmt"
	"log"
	"os"
	"path/filepath"
	"runtime"
	"syscall"
	"unsafe"

	"github.com/jchv/go-webview2/pkg/edge"
	"github.com/jchv/go-webview2/webviewloader"
	"golang.org/x/sys/windows"
)

var (
	user32        = windows.NewLazySystemDLL("user32.dll")
	kernel32      = windows.NewLazySystemDLL("kernel32.dll")
	shlwapi       = windows.NewLazySystemDLL("shlwapi.dll")
	windowBrowser *edge.Chromium
)

type wndClass struct {
	size, style                        uint32
	proc                               uintptr
	classExtra, winExtra               int32
	instance, icon, cursor, background uintptr
	menu, name                         *uint16
	smallIcon                          uintptr
}
type winMsg struct {
	hwnd           uintptr
	message        uint32
	wParam, lParam uintptr
	time           uint32
	x, y           int32
	private        uint32
}

func appError(err error) {
	label := windows.StringToUTF16Ptr("IBRA FIT COACH")
	message := windows.StringToUTF16Ptr(err.Error())
	_, _, _ = user32.NewProc("MessageBoxW").Call(0, uintptr(unsafe.Pointer(message)), uintptr(unsafe.Pointer(label)), 0x10)
	runtime.KeepAlive(label)
	runtime.KeepAlive(message)
}

func windowProc(hwnd, msg, wp, lp uintptr) uintptr {
	switch msg {
	case 0x0002: // WM_DESTROY
		_, _, _ = user32.NewProc("PostQuitMessage").Call(0)
		return 0
	case 0x0005: // WM_SIZE
		if windowBrowser != nil && windowBrowser.GetController() != nil {
			windowBrowser.Resize()
		}
	case 0x0003: // WM_MOVE
		if windowBrowser != nil && windowBrowser.GetController() != nil {
			_ = windowBrowser.NotifyParentWindowPositionChanged()
		}
	case 0x0007: // WM_SETFOCUS
		if windowBrowser != nil && windowBrowser.GetController() != nil {
			windowBrowser.Focus()
		}
	}
	r, _, _ := user32.NewProc("DefWindowProcW").Call(hwnd, msg, wp, lp)
	return r
}

func createWindow() (uintptr, error) {
	hinst, _, err := kernel32.NewProc("GetModuleHandleW").Call(0)
	if hinst == 0 {
		return 0, err
	}
	icon, _, _ := user32.NewProc("LoadImageW").Call(hinst, 1, 1, 0, 0, 0x8040)
	cursor, _, _ := user32.NewProc("LoadCursorW").Call(0, 32512)
	className := windows.StringToUTF16Ptr("IBRAFitCoachWindow")
	wc := wndClass{proc: windows.NewCallback(windowProc), instance: hinst, icon: icon, smallIcon: icon, cursor: cursor, background: 16, name: className}
	wc.size = uint32(unsafe.Sizeof(wc))
	id, _, err := user32.NewProc("RegisterClassExW").Call(uintptr(unsafe.Pointer(&wc)))
	runtime.KeepAlive(&wc)
	if id == 0 {
		return 0, err
	}
	windowTitle := windows.StringToUTF16Ptr("IBRA FIT COACH")
	hwnd, _, err := user32.NewProc("CreateWindowExW").Call(0, uintptr(unsafe.Pointer(className)), uintptr(unsafe.Pointer(windowTitle)), 0xCF0000, 0x80000000, 0x80000000, 1180, 840, 0, 0, hinst, 0)
	runtime.KeepAlive(className)
	runtime.KeepAlive(windowTitle)
	if hwnd == 0 {
		return 0, err
	}
	return hwnd, nil
}

func configureBrowser(browser *edge.Chromium) error {
	if err := hookNavigation(browser); err != nil {
		return err
	}
	browser.WebResourceRequestedCallback = func(req *edge.ICoreWebView2WebResourceRequest, args *edge.ICoreWebView2WebResourceRequestedEventArgs) {
		uri, _ := req.GetUri()
		// Blob URLs refer to an in-memory file selected by the local user.
		// WebView2 normally handles them internally before invoking this callback.
		if len(uri) > len("blob:"+assetOrigin+"/") && uri[:len("blob:"+assetOrigin+"/")] == "blob:"+assetOrigin+"/" {
			return
		}
		method, _ := comString(unsafe.Pointer(req), 5)
		a := getAsset(uri, method)
		if err := respond(browser, args, a); err != nil {
			log.Print("asset response refused")
			// No request reaches a real server: the renderer-only origin uses
			// .invalid, and the proxy fallback rejects unhandled network traffic.
		}
	}
	browser.AddWebResourceRequestedFilter("*", edge.COREWEBVIEW2_WEB_RESOURCE_CONTEXT_ALL)
	settings, err := browser.GetSettings()
	if err != nil {
		return err
	}
	for _, setter := range []func(bool) error{settings.PutAreHostObjectsAllowed, settings.PutIsWebMessageEnabled, settings.PutAreDefaultContextMenusEnabled, settings.PutAreDevToolsEnabled, settings.PutIsStatusBarEnabled} {
		if err := setter(false); err != nil {
			return err
		}
	}
	browser.Init(`Object.defineProperty(window,'IBRA_NATIVE',{value:'windows'}); document.addEventListener('DOMContentLoaded',()=>{const b=document.getElementById('install');if(b)b.hidden=true;});`)
	return nil
}

func run() error {
	if ver, err := webviewloader.GetInstalledVersion(); err != nil || ver == "" {
		return fmt.Errorf("Microsoft Edge WebView2 Runtime is required. Install the Evergreen Runtime from Microsoft, then restart IBRA FIT COACH.")
	}
	root, err := windows.KnownFolderPath(windows.FOLDERID_LocalAppData, 0)
	if err != nil {
		return err
	}

	// All app bytes come from the embedded virtual host. If WebView2 itself
	// ever attempts a network request, use a closed-loopback proxy as defense in depth.
	if err = os.Setenv("WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS", "--disable-background-networking --disable-component-update --disable-extensions --proxy-server=http://127.0.0.1:9 --proxy-bypass-list=<-loopback>"); err != nil {
		return err
	}

	hwnd, err := createWindow()
	if err != nil {
		return err
	}
	windowBrowser = edge.NewChromium()
	windowBrowser.DataPath = filepath.Join(root, "IBRA FIT COACH", "LocalProfile")
	windowBrowser.SetGlobalPermission(edge.CoreWebView2PermissionStateDeny)
	if !windowBrowser.Embed(hwnd) || windowBrowser.GetController() == nil {
		return fmt.Errorf("Could not start WebView2.")
	}
	defer comCall(unsafe.Pointer(windowBrowser.GetController()), 24) // Close
	if err := configureBrowser(windowBrowser); err != nil {
		return err
	}
	_, _, _ = user32.NewProc("ShowWindow").Call(hwnd, 5)
	_, _, _ = user32.NewProc("UpdateWindow").Call(hwnd)
	windowBrowser.Resize()
	windowBrowser.Navigate(assetOrigin + "/")
	var msg winMsg
	for {
		n, _, callErr := user32.NewProc("GetMessageW").Call(uintptr(unsafe.Pointer(&msg)), 0, 0, 0)
		if int32(n) == 0 {
			return nil
		}
		if int32(n) < 0 {
			return callErr
		}
		_, _, _ = user32.NewProc("TranslateMessage").Call(uintptr(unsafe.Pointer(&msg)))
		_, _, _ = user32.NewProc("DispatchMessageW").Call(uintptr(unsafe.Pointer(&msg)))
	}
}

//go:uintptrescapes
func comCall(obj unsafe.Pointer, slot int, args ...uintptr) uintptr {
	vt := *(*unsafe.Pointer)(obj)
	method := *(*uintptr)(unsafe.Add(vt, slot*int(unsafe.Sizeof(uintptr(0)))))
	r, _, _ := syscall.SyscallN(method, append([]uintptr{uintptr(obj)}, args...)...)
	return r
}

func failed(hr uintptr) bool { return int32(hr) < 0 }

func comString(obj unsafe.Pointer, slot int) (string, error) {
	var value *uint16
	hr := comCall(obj, slot, uintptr(unsafe.Pointer(&value)))
	if failed(hr) {
		return "", fmt.Errorf("HRESULT 0x%08x", uint32(hr))
	}
	if value == nil {
		return "", nil
	}
	defer windows.CoTaskMemFree(unsafe.Pointer(value))
	return windows.UTF16PtrToString(value), nil
}

func main() {
	runtime.LockOSThread()
	defer runtime.UnlockOSThread()
	if err := run(); err != nil {
		appError(err)
		os.Exit(1)
	}
}
