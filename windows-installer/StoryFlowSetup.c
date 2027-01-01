#define UNICODE
#define _UNICODE
#include <windows.h>
#include <shlobj.h>
#include <shellapi.h>
#include <tlhelp32.h>
#include <stdint.h>
#include <stdio.h>
#include <string.h>
#include <wchar.h>

#define PRODUCT_NAME L"StoryFlow Studio"
#define PRODUCT_VERSION L"1.5.2"
#define PUBLISHER L"Rifat.Echo"
#define UNINSTALL_KEY L"Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\StoryFlowStudio"

#define ID_INSTALL_PATH 1001
#define ID_BROWSE_PATH 1002
#define ID_START_INSTALL 1003
#define ID_CANCEL_INSTALL 1004

static HWND g_status = NULL;
DWORD _tls_index = 0;

typedef struct InstallDialogState {
    wchar_t *install_dir;
    DWORD install_dir_count;
    HWND path_edit;
    BOOL finished;
    BOOL accepted;
} InstallDialogState;

static int storyflow_wide_copy(wchar_t *destination, size_t destination_count,
                               const wchar_t *source) {
    if (!destination || destination_count == 0) return 1;
    size_t index = 0;
    if (source) {
        while (source[index] && index + 1 < destination_count) {
            destination[index] = source[index];
            ++index;
        }
    }
    destination[index] = L'\0';
    return source && source[index] ? 1 : 0;
}

#define wcsncpy_s(destination, destination_count, source, truncate) \
    storyflow_wide_copy((destination), (destination_count), (source))
#define wcscpy_s(destination, destination_count, source) \
    storyflow_wide_copy((destination), (destination_count), (source))
#define _snwprintf_s(destination, destination_count, truncate, format, ...) \
    wsprintfW((destination), (format), __VA_ARGS__)
#define _snprintf_s(destination, destination_count, truncate, format, ...) \
    wsprintfA((destination), (format), __VA_ARGS__)

#pragma pack(push, 1)
typedef struct PayloadFooter {
    char magic[8];
    uint64_t payload_size;
} PayloadFooter;
#pragma pack(pop)

static void pump_messages(void) {
    MSG msg;
    while (PeekMessageW(&msg, NULL, 0, 0, PM_REMOVE)) {
        TranslateMessage(&msg);
        DispatchMessageW(&msg);
    }
}

static void set_status(const wchar_t *message) {
    if (!g_status) return;
    SetWindowTextW(g_status, message);
    UpdateWindow(g_status);
    pump_messages();
}

static int CALLBACK browse_callback(HWND window, UINT message, LPARAM lparam, LPARAM data) {
    (void)lparam;
    if (message == BFFM_INITIALIZED && data) {
        SendMessageW(window, BFFM_SETSELECTIONW, TRUE, data);
    }
    return 0;
}

static BOOL has_storyflow_leaf(const wchar_t *path) {
    const wchar_t *leaf = wcsrchr(path, L'\\');
    if (!leaf) leaf = path;
    else ++leaf;
    return _wcsicmp(leaf, L"StoryFlow Studio") == 0;
}

static BOOL browse_for_install_parent(HWND owner, const wchar_t *current_path,
                                      wchar_t *destination, DWORD destination_count) {
    wchar_t initial_parent[4096];
    wcsncpy_s(initial_parent, 4096, current_path, _TRUNCATE);
    if (has_storyflow_leaf(initial_parent)) {
        wchar_t *separator = wcsrchr(initial_parent, L'\\');
        if (separator && separator > initial_parent + 2) *separator = L'\0';
    }

    BROWSEINFOW browse;
    ZeroMemory(&browse, sizeof(browse));
    browse.hwndOwner = owner;
    browse.lpszTitle = L"Choose the parent folder for StoryFlow Studio";
    browse.ulFlags = BIF_RETURNONLYFSDIRS | BIF_NEWDIALOGSTYLE | BIF_EDITBOX;
    browse.lpfn = browse_callback;
    browse.lParam = (LPARAM)initial_parent;
    PIDLIST_ABSOLUTE item = SHBrowseForFolderW(&browse);
    if (!item) return FALSE;

    wchar_t selected[4096];
    BOOL ok = SHGetPathFromIDListW(item, selected);
    CoTaskMemFree(item);
    if (!ok || selected[0] == L'\0') return FALSE;

    size_t length = wcslen(selected);
    while (length > 3 && selected[length - 1] == L'\\') selected[--length] = L'\0';
    if (has_storyflow_leaf(selected)) {
        wcsncpy_s(destination, destination_count, selected, _TRUNCATE);
    } else if (length > 0 && selected[length - 1] == L'\\') {
        _snwprintf_s(destination, destination_count, _TRUNCATE,
                     L"%lsStoryFlow Studio", selected);
    } else {
        _snwprintf_s(destination, destination_count, _TRUNCATE,
                     L"%ls\\StoryFlow Studio", selected);
    }
    return TRUE;
}

static LRESULT CALLBACK install_dialog_proc(HWND window, UINT message, WPARAM wparam, LPARAM lparam) {
    InstallDialogState *state = (InstallDialogState *)GetWindowLongPtrW(window, GWLP_USERDATA);
    if (message == WM_NCCREATE) {
        CREATESTRUCTW *create = (CREATESTRUCTW *)lparam;
        state = (InstallDialogState *)create->lpCreateParams;
        SetWindowLongPtrW(window, GWLP_USERDATA, (LONG_PTR)state);
        return TRUE;
    }
    if (message == WM_COMMAND && state) {
        switch (LOWORD(wparam)) {
            case ID_BROWSE_PATH: {
                wchar_t current[4096];
                wchar_t selected[4096];
                GetWindowTextW(state->path_edit, current, 4096);
                if (browse_for_install_parent(window, current, selected, 4096)) {
                    SetWindowTextW(state->path_edit, selected);
                }
                return 0;
            }
            case ID_START_INSTALL: {
                wchar_t selected[4096];
                GetWindowTextW(state->path_edit, selected, 4096);
                size_t length = wcslen(selected);
                while (length > 3 && (selected[length - 1] == L'\\' || selected[length - 1] == L'/')) {
                    selected[--length] = L'\0';
                }
                if (length < 4 || selected[1] != L':' ||
                    (selected[2] != L'\\' && selected[2] != L'/') ||
                    !has_storyflow_leaf(selected)) {
                    MessageBoxW(window,
                        L"Choose a local drive folder ending in 'StoryFlow Studio'.\n\n"
                        L"For example: C:\\Program Files\\Rifat.Echo\\StoryFlow Studio",
                        L"Invalid installation folder", MB_OK | MB_ICONWARNING);
                    return 0;
                }
                wcsncpy_s(state->install_dir, state->install_dir_count, selected, _TRUNCATE);
                state->accepted = TRUE;
                state->finished = TRUE;
                DestroyWindow(window);
                return 0;
            }
            case ID_CANCEL_INSTALL:
                state->finished = TRUE;
                state->accepted = FALSE;
                DestroyWindow(window);
                return 0;
        }
    }
    if (message == WM_CLOSE && state) {
        state->finished = TRUE;
        state->accepted = FALSE;
        DestroyWindow(window);
        return 0;
    }
    return DefWindowProcW(window, message, wparam, lparam);
}

static BOOL choose_install_directory(HINSTANCE instance, wchar_t *install_dir,
                                     DWORD install_dir_count, const wchar_t *data_dir) {
    WNDCLASSW wc;
    ZeroMemory(&wc, sizeof(wc));
    wc.lpfnWndProc = install_dialog_proc;
    wc.hInstance = instance;
    wc.hIcon = LoadIconW(instance, MAKEINTRESOURCEW(1));
    wc.hCursor = LoadCursorW(NULL, IDC_ARROW);
    wc.hbrBackground = (HBRUSH)(COLOR_WINDOW + 1);
    wc.lpszClassName = L"StoryFlowInstallLocationWindow";
    RegisterClassW(&wc);

    InstallDialogState state;
    ZeroMemory(&state, sizeof(state));
    state.install_dir = install_dir;
    state.install_dir_count = install_dir_count;

    const int width = 690;
    const int height = 285;
    const int x = (GetSystemMetrics(SM_CXSCREEN) - width) / 2;
    const int y = (GetSystemMetrics(SM_CYSCREEN) - height) / 2;
    HWND window = CreateWindowExW(WS_EX_APPWINDOW, wc.lpszClassName,
        L"Install StoryFlow Studio 1.5.2 · Rifat.Echo",
        WS_OVERLAPPED | WS_CAPTION | WS_SYSMENU,
        x, y, width, height, NULL, NULL, instance, &state);
    if (!window) return FALSE;

    HFONT font = (HFONT)GetStockObject(DEFAULT_GUI_FONT);
    HWND heading = CreateWindowExW(0, L"STATIC", L"StoryFlow Studio 1.5.2",
        WS_CHILD | WS_VISIBLE, 24, 20, 620, 24, window, NULL, instance, NULL);
    HWND author = CreateWindowExW(0, L"STATIC", L"Author and publisher: Rifat.Echo",
        WS_CHILD | WS_VISIBLE, 24, 46, 620, 20, window, NULL, instance, NULL);
    HWND label = CreateWindowExW(0, L"STATIC",
        L"Install location (the recommended default is already selected):",
        WS_CHILD | WS_VISIBLE, 24, 80, 620, 20, window, NULL, instance, NULL);
    state.path_edit = CreateWindowExW(WS_EX_CLIENTEDGE, L"EDIT", install_dir,
        WS_CHILD | WS_VISIBLE | WS_TABSTOP | ES_AUTOHSCROLL,
        24, 105, 515, 28, window, (HMENU)(INT_PTR)ID_INSTALL_PATH, instance, NULL);
    HWND browse = CreateWindowExW(0, L"BUTTON", L"Browse...",
        WS_CHILD | WS_VISIBLE | WS_TABSTOP | BS_PUSHBUTTON,
        550, 104, 105, 30, window, (HMENU)(INT_PTR)ID_BROWSE_PATH, instance, NULL);
    wchar_t data_text[4600];
    _snwprintf_s(data_text, 4600, _TRUNCATE,
        L"Project data will remain separate and will not be removed when uninstalling:\n%ls", data_dir);
    HWND data = CreateWindowExW(0, L"STATIC", data_text,
        WS_CHILD | WS_VISIBLE, 24, 145, 630, 42, window, NULL, instance, NULL);
    HWND install = CreateWindowExW(0, L"BUTTON", L"Install",
        WS_CHILD | WS_VISIBLE | WS_TABSTOP | BS_DEFPUSHBUTTON,
        438, 204, 105, 32, window, (HMENU)(INT_PTR)ID_START_INSTALL, instance, NULL);
    HWND cancel = CreateWindowExW(0, L"BUTTON", L"Cancel",
        WS_CHILD | WS_VISIBLE | WS_TABSTOP | BS_PUSHBUTTON,
        550, 204, 105, 32, window, (HMENU)(INT_PTR)ID_CANCEL_INSTALL, instance, NULL);
    HWND controls[] = {heading, author, label, state.path_edit, browse, data, install, cancel};
    for (size_t index = 0; index < sizeof(controls) / sizeof(controls[0]); ++index) {
        SendMessageW(controls[index], WM_SETFONT, (WPARAM)font, TRUE);
    }
    ShowWindow(window, SW_SHOW);
    UpdateWindow(window);
    SetFocus(install);

    MSG message;
    while (!state.finished && GetMessageW(&message, NULL, 0, 0) > 0) {
        if (!IsDialogMessageW(window, &message)) {
            TranslateMessage(&message);
            DispatchMessageW(&message);
        }
    }
    return state.accepted;
}

static void show_error(const wchar_t *title, const wchar_t *message, DWORD error_code) {
    wchar_t details[1024] = L"";
    wchar_t output[1800];
    if (error_code) {
        FormatMessageW(FORMAT_MESSAGE_FROM_SYSTEM | FORMAT_MESSAGE_IGNORE_INSERTS,
                       NULL, error_code, 0, details, 1024, NULL);
        _snwprintf_s(output, 1800, _TRUNCATE, L"%ls\n\nWindows error %lu: %ls",
                     message, (unsigned long)error_code, details);
    } else {
        _snwprintf_s(output, 1800, _TRUNCATE, L"%ls", message);
    }
    MessageBoxW(NULL, output, title, MB_OK | MB_ICONERROR);
}

static void show_install_error(const wchar_t *log_path, DWORD exit_code) {
    wchar_t output[2000];
    _snwprintf_s(output, 2000, _TRUNCATE,
        L"StoryFlow Studio could not be installed. No project data was changed.\n\n"
        L"A diagnostic log containing the installation error was saved here:\n%ls\n\n"
        L"Installer exit code: %lu",
        log_path, (unsigned long)exit_code);
    MessageBoxW(NULL, output, L"StoryFlow Studio Setup · Rifat.Echo", MB_OK | MB_ICONERROR);
}

static LRESULT CALLBACK setup_window_proc(HWND window, UINT message, WPARAM wparam, LPARAM lparam) {
    if (message == WM_CLOSE) return 0;
    return DefWindowProcW(window, message, wparam, lparam);
}

static HWND create_setup_window(HINSTANCE instance) {
    WNDCLASSW wc;
    ZeroMemory(&wc, sizeof(wc));
    wc.lpfnWndProc = setup_window_proc;
    wc.hInstance = instance;
    wc.hIcon = LoadIconW(instance, MAKEINTRESOURCEW(1));
    wc.hCursor = LoadCursorW(NULL, IDC_WAIT);
    wc.hbrBackground = (HBRUSH)(COLOR_WINDOW + 1);
    wc.lpszClassName = L"StoryFlowSetupWindow";
    RegisterClassW(&wc);

    const int width = 540;
    const int height = 180;
    const int x = (GetSystemMetrics(SM_CXSCREEN) - width) / 2;
    const int y = (GetSystemMetrics(SM_CYSCREEN) - height) / 2;
    HWND window = CreateWindowExW(WS_EX_TOPMOST, wc.lpszClassName,
        L"StoryFlow Studio Setup · Rifat.Echo", WS_OVERLAPPED | WS_CAPTION | WS_SYSMENU,
        x, y, width, height, NULL, NULL, instance, NULL);
    g_status = CreateWindowExW(0, L"STATIC",
        L"Preparing StoryFlow Studio by Rifat.Echo...\n\nPlease wait. This may take a minute.",
        WS_CHILD | WS_VISIBLE | SS_CENTER,
        25, 35, width - 50, 85, window, NULL, instance, NULL);
    SendMessageW(g_status, WM_SETFONT, (WPARAM)GetStockObject(DEFAULT_GUI_FONT), TRUE);
    ShowWindow(window, SW_SHOW);
    UpdateWindow(window);
    return window;
}

static BOOL read_payload_footer(HANDLE source, LARGE_INTEGER *payload_position, PayloadFooter *footer) {
    LARGE_INTEGER file_size;
    if (!GetFileSizeEx(source, &file_size) || file_size.QuadPart < (LONGLONG)sizeof(PayloadFooter)) {
        SetLastError(ERROR_BAD_FORMAT);
        return FALSE;
    }
    LARGE_INTEGER footer_position;
    footer_position.QuadPart = file_size.QuadPart - (LONGLONG)sizeof(PayloadFooter);
    if (!SetFilePointerEx(source, footer_position, NULL, FILE_BEGIN)) return FALSE;

    DWORD read = 0;
    if (!ReadFile(source, footer, sizeof(*footer), &read, NULL) ||
        read != sizeof(*footer) || memcmp(footer->magic, "SFPAYLD1", 8) != 0 ||
        footer->payload_size == 0 ||
        footer->payload_size > (uint64_t)(file_size.QuadPart - sizeof(PayloadFooter))) {
        SetLastError(ERROR_BAD_FORMAT);
        return FALSE;
    }
    payload_position->QuadPart = file_size.QuadPart - (LONGLONG)sizeof(PayloadFooter) -
                                 (LONGLONG)footer->payload_size;
    return payload_position->QuadPart > 0;
}

static BOOL copy_bytes(HANDLE source, HANDLE target, uint64_t remaining) {
    const DWORD buffer_size = 1024 * 1024;
    BYTE *buffer = (BYTE *)VirtualAlloc(NULL, buffer_size, MEM_COMMIT | MEM_RESERVE, PAGE_READWRITE);
    if (!buffer) {
        SetLastError(ERROR_NOT_ENOUGH_MEMORY);
        return FALSE;
    }
    BOOL ok = TRUE;
    while (remaining > 0) {
        DWORD request = remaining > buffer_size ? buffer_size : (DWORD)remaining;
        DWORD read = 0;
        DWORD written = 0;
        if (!ReadFile(source, buffer, request, &read, NULL) || read != request ||
            !WriteFile(target, buffer, read, &written, NULL) || written != read) {
            ok = FALSE;
            break;
        }
        remaining -= read;
        pump_messages();
    }
    VirtualFree(buffer, 0, MEM_RELEASE);
    return ok;
}

static BOOL open_self(HANDLE *source) {
    wchar_t self_path[32768];
    if (!GetModuleFileNameW(NULL, self_path, 32768)) return FALSE;
    *source = CreateFileW(self_path, GENERIC_READ, FILE_SHARE_READ, NULL, OPEN_EXISTING,
                          FILE_ATTRIBUTE_NORMAL, NULL);
    return *source != INVALID_HANDLE_VALUE;
}

static BOOL copy_payload_from_self(const wchar_t *destination, uint64_t *payload_size_out) {
    HANDLE source;
    if (!open_self(&source)) return FALSE;
    PayloadFooter footer;
    LARGE_INTEGER payload_position;
    if (!read_payload_footer(source, &payload_position, &footer) ||
        !SetFilePointerEx(source, payload_position, NULL, FILE_BEGIN)) {
        CloseHandle(source);
        return FALSE;
    }
    HANDLE target = CreateFileW(destination, GENERIC_WRITE, 0, NULL, CREATE_ALWAYS,
                                FILE_ATTRIBUTE_TEMPORARY, NULL);
    if (target == INVALID_HANDLE_VALUE) {
        CloseHandle(source);
        return FALSE;
    }
    BOOL ok = copy_bytes(source, target, footer.payload_size);
    FlushFileBuffers(target);
    CloseHandle(target);
    CloseHandle(source);
    if (ok && payload_size_out) *payload_size_out = footer.payload_size;
    return ok;
}

static BOOL copy_native_uninstaller(const wchar_t *destination) {
    HANDLE source;
    if (!open_self(&source)) return FALSE;
    PayloadFooter footer;
    LARGE_INTEGER payload_position;
    if (!read_payload_footer(source, &payload_position, &footer)) {
        CloseHandle(source);
        return FALSE;
    }
    LARGE_INTEGER start;
    start.QuadPart = 0;
    if (!SetFilePointerEx(source, start, NULL, FILE_BEGIN)) {
        CloseHandle(source);
        return FALSE;
    }
    HANDLE target = CreateFileW(destination, GENERIC_WRITE, 0, NULL, CREATE_ALWAYS,
                                FILE_ATTRIBUTE_NORMAL, NULL);
    if (target == INVALID_HANDLE_VALUE) {
        CloseHandle(source);
        return FALSE;
    }
    BOOL ok = copy_bytes(source, target, (uint64_t)payload_position.QuadPart);
    FlushFileBuffers(target);
    CloseHandle(target);
    CloseHandle(source);
    return ok;
}

static DWORD run_process_and_wait(wchar_t *command_line) {
    STARTUPINFOW startup;
    PROCESS_INFORMATION process;
    ZeroMemory(&startup, sizeof(startup));
    ZeroMemory(&process, sizeof(process));
    startup.cb = sizeof(startup);
    startup.dwFlags = STARTF_USESHOWWINDOW;
    startup.wShowWindow = SW_HIDE;
    if (!CreateProcessW(NULL, command_line, NULL, NULL, FALSE, CREATE_NO_WINDOW,
                        NULL, NULL, &startup, &process)) return GetLastError();
    while (WaitForSingleObject(process.hProcess, 100) == WAIT_TIMEOUT) pump_messages();
    DWORD exit_code = ERROR_GEN_FAILURE;
    GetExitCodeProcess(process.hProcess, &exit_code);
    CloseHandle(process.hThread);
    CloseHandle(process.hProcess);
    return exit_code;
}

static BOOL set_registry_string(HKEY key, const wchar_t *name, const wchar_t *value) {
    return RegSetValueExW(key, name, 0, REG_SZ, (const BYTE *)value,
                          (DWORD)((wcslen(value) + 1) * sizeof(wchar_t))) == ERROR_SUCCESS;
}

static BOOL read_install_dir_from_registry(HKEY root, REGSAM extra_access,
                                           wchar_t *destination, DWORD destination_count) {
    destination[0] = L'\0';
    HKEY key;
    if (RegOpenKeyExW(root, UNINSTALL_KEY, 0, KEY_READ | extra_access, &key) != ERROR_SUCCESS) {
        return FALSE;
    }
    DWORD type = 0;
    DWORD bytes = destination_count * sizeof(wchar_t);
    if (RegQueryValueExW(key, L"InstallLocation", NULL, &type, (BYTE *)destination, &bytes) != ERROR_SUCCESS || type != REG_SZ) {
        destination[0] = L'\0';
    }
    RegCloseKey(key);
    return destination[0] != L'\0';
}

static void read_previous_install_dir(wchar_t *destination, DWORD destination_count) {
    if (read_install_dir_from_registry(HKEY_LOCAL_MACHINE, KEY_WOW64_64KEY,
                                       destination, destination_count)) return;
    read_install_dir_from_registry(HKEY_CURRENT_USER, 0, destination, destination_count);
}

static BOOL register_uninstaller(const wchar_t *install_dir, uint64_t payload_size) {
    HKEY key;
    DWORD disposition;
    if (RegCreateKeyExW(HKEY_LOCAL_MACHINE, UNINSTALL_KEY, 0, NULL, 0,
                        KEY_WRITE | KEY_WOW64_64KEY, NULL, &key, &disposition) != ERROR_SUCCESS) {
        return FALSE;
    }

    wchar_t app_path[4096];
    wchar_t icon_path[4200];
    wchar_t uninstaller_path[4096];
    wchar_t uninstall_command[8192];
    wchar_t quiet_command[8192];
    wchar_t install_date[16];
    SYSTEMTIME local_time;
    GetLocalTime(&local_time);

    _snwprintf_s(app_path, 4096, _TRUNCATE, L"%ls\\StoryFlow Studio.exe", install_dir);
    _snwprintf_s(icon_path, 4200, _TRUNCATE, L"%ls,0", app_path);
    _snwprintf_s(uninstaller_path, 4096, _TRUNCATE, L"%ls\\Uninstall StoryFlow Studio.exe", install_dir);
    _snwprintf_s(uninstall_command, 8192, _TRUNCATE, L"\"%ls\" /uninstall", uninstaller_path);
    _snwprintf_s(quiet_command, 8192, _TRUNCATE, L"\"%ls\" /uninstall /quiet", uninstaller_path);
    _snwprintf_s(install_date, 16, _TRUNCATE, L"%04u%02u%02u",
        local_time.wYear, local_time.wMonth, local_time.wDay);

    DWORD one = 1;
    DWORD estimated_kb = (DWORD)((payload_size * 5ULL / 2ULL) / 1024ULL);
    BOOL ok = TRUE;
    ok &= set_registry_string(key, L"DisplayName", L"StoryFlow Studio · Rifat.Echo");
    ok &= set_registry_string(key, L"DisplayVersion", PRODUCT_VERSION);
    ok &= set_registry_string(key, L"Publisher", PUBLISHER);
    ok &= set_registry_string(key, L"InstallLocation", install_dir);
    ok &= set_registry_string(key, L"DisplayIcon", icon_path);
    ok &= set_registry_string(key, L"UninstallString", uninstall_command);
    ok &= set_registry_string(key, L"QuietUninstallString", quiet_command);
    ok &= set_registry_string(key, L"InstallDate", install_date);
    ok &= RegSetValueExW(key, L"NoModify", 0, REG_DWORD, (BYTE *)&one, sizeof(one)) == ERROR_SUCCESS;
    ok &= RegSetValueExW(key, L"NoRepair", 0, REG_DWORD, (BYTE *)&one, sizeof(one)) == ERROR_SUCCESS;
    ok &= RegSetValueExW(key, L"EstimatedSize", 0, REG_DWORD,
                         (BYTE *)&estimated_kb, sizeof(estimated_kb)) == ERROR_SUCCESS;
    RegCloseKey(key);
    return ok;
}

static void terminate_storyflow(void) {
    HANDLE snapshot = CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS, 0);
    if (snapshot == INVALID_HANDLE_VALUE) return;
    PROCESSENTRY32W entry;
    ZeroMemory(&entry, sizeof(entry));
    entry.dwSize = sizeof(entry);
    if (Process32FirstW(snapshot, &entry)) {
        do {
            if (_wcsicmp(entry.szExeFile, L"StoryFlow Studio.exe") == 0) {
                HANDLE process = OpenProcess(PROCESS_TERMINATE | SYNCHRONIZE, FALSE, entry.th32ProcessID);
                if (process) {
                    TerminateProcess(process, 0);
                    WaitForSingleObject(process, 3000);
                    CloseHandle(process);
                }
            }
        } while (Process32NextW(snapshot, &entry));
    }
    CloseHandle(snapshot);
}

static void remove_shortcuts(void) {
    wchar_t folder[MAX_PATH];
    wchar_t target[4096];
    if (SHGetFolderPathW(NULL, CSIDL_COMMON_DESKTOPDIRECTORY, NULL, SHGFP_TYPE_CURRENT, folder) == S_OK) {
        _snwprintf_s(target, 4096, _TRUNCATE, L"%ls\\StoryFlow Studio.lnk", folder);
        DeleteFileW(target);
    }
    if (SHGetFolderPathW(NULL, CSIDL_COMMON_PROGRAMS, NULL, SHGFP_TYPE_CURRENT, folder) == S_OK) {
        wchar_t menu[4096];
        _snwprintf_s(menu, 4096, _TRUNCATE, L"%ls\\Rifat.Echo", folder);
        const wchar_t *links[] = {
            L"StoryFlow Studio.lnk",
            L"Uninstall StoryFlow Studio.lnk",
            L"Open StoryFlow installation folder.lnk",
            L"Open StoryFlow project data folder.lnk"
        };
        for (size_t index = 0; index < sizeof(links) / sizeof(links[0]); ++index) {
            _snwprintf_s(target, 4096, _TRUNCATE, L"%ls\\%ls", menu, links[index]);
            DeleteFileW(target);
        }
        RemoveDirectoryW(menu);
    }
}

static BOOL schedule_install_folder_cleanup(const wchar_t *install_dir) {
    wchar_t temp_folder[MAX_PATH];
    wchar_t temp_file[MAX_PATH];
    wchar_t command_file[MAX_PATH + 8];
    if (!GetTempPathW(MAX_PATH, temp_folder) ||
        !GetTempFileNameW(temp_folder, L"SFU", 0, temp_file)) return FALSE;
    DeleteFileW(temp_file);
    _snwprintf_s(command_file, MAX_PATH + 8, _TRUNCATE, L"%ls.cmd", temp_file);

    char install_ansi[4096];
    if (!WideCharToMultiByte(CP_ACP, 0, install_dir, -1, install_ansi, 4096, NULL, NULL)) return FALSE;
    char script[10000];
    _snprintf_s(script, sizeof(script), _TRUNCATE,
        "@echo off\r\ntimeout /t 2 /nobreak >nul\r\nrmdir /s /q \"%s\"\r\ndel /q \"%%~f0\"\r\n",
        install_ansi);
    HANDLE output = CreateFileW(command_file, GENERIC_WRITE, 0, NULL, CREATE_ALWAYS,
                                FILE_ATTRIBUTE_HIDDEN | FILE_ATTRIBUTE_TEMPORARY, NULL);
    if (output == INVALID_HANDLE_VALUE) return FALSE;
    DWORD written = 0;
    DWORD length = (DWORD)strlen(script);
    BOOL ok = WriteFile(output, script, length, &written, NULL) && written == length;
    CloseHandle(output);
    if (!ok) return FALSE;

    wchar_t command_line[8192];
    _snwprintf_s(command_line, 8192, _TRUNCATE, L"cmd.exe /d /c \"\"%ls\"\"", command_file);
    STARTUPINFOW startup;
    PROCESS_INFORMATION process;
    ZeroMemory(&startup, sizeof(startup));
    ZeroMemory(&process, sizeof(process));
    startup.cb = sizeof(startup);
    startup.dwFlags = STARTF_USESHOWWINDOW;
    startup.wShowWindow = SW_HIDE;
    if (!CreateProcessW(NULL, command_line, NULL, NULL, FALSE, CREATE_NO_WINDOW,
                        NULL, NULL, &startup, &process)) return FALSE;
    CloseHandle(process.hThread);
    CloseHandle(process.hProcess);
    return TRUE;
}

static int run_uninstaller(BOOL quiet) {
    wchar_t registered_dir[4096];
    wchar_t self_path[4096];
    wchar_t install_dir[4096];
    wchar_t data_dir[4096];
    wchar_t roaming[MAX_PATH];
    if (!GetModuleFileNameW(NULL, self_path, 4096) ||
        !read_install_dir_from_registry(HKEY_LOCAL_MACHINE, KEY_WOW64_64KEY,
                                        registered_dir, 4096)) {
        if (!quiet) show_error(L"Uninstall StoryFlow Studio", L"Windows could not resolve the installation folder.", GetLastError());
        return 1;
    }
    wcsncpy_s(install_dir, 4096, self_path, _TRUNCATE);
    wchar_t *separator = wcsrchr(install_dir, L'\\');
    if (!separator) return 1;
    *separator = L'\0';
    if (_wcsicmp(install_dir, registered_dir) != 0 || !has_storyflow_leaf(install_dir)) {
        if (!quiet) show_error(L"Uninstall StoryFlow Studio", L"The uninstaller does not match the folder registered by Windows, so no files were removed.", 0);
        return 2;
    }
    data_dir[0] = L'\0';
    if (SHGetFolderPathW(NULL, CSIDL_APPDATA, NULL, SHGFP_TYPE_CURRENT, roaming) == S_OK) {
        _snwprintf_s(data_dir, 4096, _TRUNCATE, L"%ls\\Rifat.Echo\\StoryFlow Studio", roaming);
    }
    if (!quiet) {
        wchar_t prompt[9000];
        _snwprintf_s(prompt, 9000, _TRUNCATE,
            L"Uninstall StoryFlow Studio by Rifat.Echo?\n\nApplication files will be removed from:\n%ls\n\nYour project data will be preserved at:\n%ls",
            install_dir, data_dir);
        if (MessageBoxW(NULL, prompt, L"Uninstall StoryFlow Studio · Rifat.Echo",
                        MB_YESNO | MB_ICONQUESTION | MB_DEFBUTTON2) != IDYES) return 0;
    }

    terminate_storyflow();
    remove_shortcuts();
    RegDeleteTreeW(HKEY_LOCAL_MACHINE, UNINSTALL_KEY);

    if (!quiet) {
        wchar_t complete[9000];
        _snwprintf_s(complete, 9000, _TRUNCATE,
            L"StoryFlow Studio was uninstalled.\n\nYour project data was preserved at:\n%ls",
            data_dir);
        MessageBoxW(NULL, complete, L"StoryFlow Studio · Rifat.Echo", MB_OK | MB_ICONINFORMATION);
    }
    if (!schedule_install_folder_cleanup(install_dir)) {
        MoveFileExW(self_path, NULL, MOVEFILE_DELAY_UNTIL_REBOOT);
        return 3;
    }
    return 0;
}

int WINAPI wWinMain(HINSTANCE instance, HINSTANCE previous, PWSTR command_line, int show_command) {
    (void)previous;
    (void)show_command;
    if (wcsstr(command_line, L"/uninstall") || wcsstr(command_line, L"-uninstall")) {
        return run_uninstaller(wcsstr(command_line, L"/quiet") != NULL);
    }

    wchar_t program_files[MAX_PATH];
    wchar_t roaming_app_data[MAX_PATH];
    wchar_t local_app_data[MAX_PATH];
    wchar_t install_dir[4096];
    wchar_t data_dir[4096];
    wchar_t legacy_dir[4096];
    wchar_t previous_install_dir[4096];
    wchar_t app_path[4096];
    wchar_t uninstaller_path[4096];
    if (SHGetFolderPathW(NULL, CSIDL_PROGRAM_FILES | CSIDL_FLAG_CREATE, NULL,
                         SHGFP_TYPE_CURRENT, program_files) != S_OK ||
        SHGetFolderPathW(NULL, CSIDL_APPDATA | CSIDL_FLAG_CREATE, NULL,
                         SHGFP_TYPE_CURRENT, roaming_app_data) != S_OK ||
        SHGetFolderPathW(NULL, CSIDL_LOCAL_APPDATA | CSIDL_FLAG_CREATE, NULL,
                         SHGFP_TYPE_CURRENT, local_app_data) != S_OK) {
        show_error(L"StoryFlow Studio Setup · Rifat.Echo", L"Windows could not resolve the required folders.", GetLastError());
        return 1;
    }
    _snwprintf_s(install_dir, 4096, _TRUNCATE, L"%ls\\Rifat.Echo\\StoryFlow Studio", program_files);
    _snwprintf_s(data_dir, 4096, _TRUNCATE, L"%ls\\Rifat.Echo\\StoryFlow Studio", roaming_app_data);
    _snwprintf_s(legacy_dir, 4096, _TRUNCATE, L"%ls\\Programs\\Rifat.Echo\\StoryFlow Studio", local_app_data);
    read_previous_install_dir(previous_install_dir, 4096);
    if (!choose_install_directory(instance, install_dir, 4096, data_dir)) return 0;
    _snwprintf_s(app_path, 4096, _TRUNCATE, L"%ls\\StoryFlow Studio.exe", install_dir);
    _snwprintf_s(uninstaller_path, 4096, _TRUNCATE, L"%ls\\Uninstall StoryFlow Studio.exe", install_dir);

    HWND setup_window = create_setup_window(instance);
    wchar_t temp_folder[MAX_PATH];
    wchar_t temp_file[MAX_PATH];
    wchar_t temp_zip[MAX_PATH + 8];
    wchar_t stage_folder[MAX_PATH];
    wchar_t log_path[MAX_PATH];
    if (!GetTempPathW(MAX_PATH, temp_folder) ||
        !GetTempFileNameW(temp_folder, L"SFI", 0, temp_file)) {
        DWORD error_code = GetLastError();
        DestroyWindow(setup_window);
        show_error(L"StoryFlow Studio Setup · Rifat.Echo", L"Windows could not prepare the temporary installation folder.", error_code);
        return 1;
    }
    DeleteFileW(temp_file);
    _snwprintf_s(temp_zip, MAX_PATH + 8, _TRUNCATE, L"%ls.zip", temp_file);
    _snwprintf_s(stage_folder, MAX_PATH, _TRUNCATE, L"%lsStoryFlow-Setup-%lu", temp_folder, (unsigned long)GetCurrentProcessId());
    _snwprintf_s(log_path, MAX_PATH, _TRUNCATE, L"%lsStoryFlow-Setup-%lu.log", temp_folder, (unsigned long)GetCurrentProcessId());

    set_status(L"Unpacking the verified StoryFlow Studio application...\n\nAuthor: Rifat.Echo");
    uint64_t payload_size = 0;
    if (!copy_payload_from_self(temp_zip, &payload_size)) {
        DWORD error_code = GetLastError();
        DeleteFileW(temp_zip);
        DestroyWindow(setup_window);
        show_error(L"StoryFlow Studio Setup · Rifat.Echo", L"The installer payload is missing or damaged.", error_code);
        return 2;
    }

    SetEnvironmentVariableW(L"STORYFLOW_ZIP", temp_zip);
    SetEnvironmentVariableW(L"STORYFLOW_STAGE", stage_folder);
    SetEnvironmentVariableW(L"STORYFLOW_DEST", install_dir);
    SetEnvironmentVariableW(L"STORYFLOW_DATA", data_dir);
    SetEnvironmentVariableW(L"STORYFLOW_LEGACY", legacy_dir);
    SetEnvironmentVariableW(L"STORYFLOW_PREVIOUS", previous_install_dir);
    SetEnvironmentVariableW(L"STORYFLOW_LOG", log_path);

    set_status(L"Installing StoryFlow Studio in the selected folder...\n\nPublisher: Rifat.Echo");
    wchar_t powershell_command[24576];
    wcscpy_s(powershell_command, 24576,
        L"powershell.exe -NoProfile -NonInteractive -ExecutionPolicy Bypass -Command \"& {"
        L"$ErrorActionPreference='Stop';"
        L"$zip=$env:STORYFLOW_ZIP;$stage=$env:STORYFLOW_STAGE;$dest=$env:STORYFLOW_DEST;$data=$env:STORYFLOW_DATA;$legacy=$env:STORYFLOW_LEGACY;$previous=$env:STORYFLOW_PREVIOUS;$log=$env:STORYFLOW_LOG;"
        L"try{"
        L"Set-Content -LiteralPath $log -Value ('StoryFlow Studio 1.5.2 Setup by Rifat.Echo started: '+(Get-Date)) -Encoding UTF8;"
        L"Get-Process -Name 'StoryFlow Studio' -ErrorAction SilentlyContinue|Stop-Process -Force;Start-Sleep -Milliseconds 700;"
        L"if(Test-Path -LiteralPath $stage){Remove-Item -LiteralPath $stage -Recurse -Force};New-Item -ItemType Directory -Force -Path $stage|Out-Null;"
        L"Expand-Archive -LiteralPath $zip -DestinationPath $stage -Force;"
        L"$src=(Get-ChildItem -LiteralPath $stage -Directory|Select-Object -First 1).FullName;if([string]::IsNullOrWhiteSpace($src)){throw 'StoryFlow payload folder is missing'};"
        L"if(Test-Path -LiteralPath $dest){Remove-Item -LiteralPath $dest -Recurse -Force};New-Item -ItemType Directory -Force -Path $dest|Out-Null;"
        L"Get-ChildItem -LiteralPath $src -Force|Copy-Item -Destination $dest -Recurse -Force;"
        L"$exe=Join-Path $dest 'StoryFlow Studio.exe';if(-not(Test-Path -LiteralPath $exe)){throw 'Application executable is missing'};"
        L"$ws=New-Object -ComObject WScript.Shell;$sm=Join-Path $env:ProgramData 'Microsoft\\Windows\\Start Menu\\Programs\\Rifat.Echo';New-Item -ItemType Directory -Force -Path $sm|Out-Null;"
        L"$s=$ws.CreateShortcut((Join-Path $sm 'StoryFlow Studio.lnk'));$s.TargetPath=$exe;$s.WorkingDirectory=$dest;$s.IconLocation=$exe;$s.Description='StoryFlow Studio by Rifat.Echo';$s.Save();"
        L"$u=$ws.CreateShortcut((Join-Path $sm 'Uninstall StoryFlow Studio.lnk'));$u.TargetPath=(Join-Path $dest 'Uninstall StoryFlow Studio.exe');$u.Arguments='/uninstall';$u.IconLocation=$exe;$u.Save();"
        L"$explorer=Join-Path $env:WINDIR 'explorer.exe';$i=$ws.CreateShortcut((Join-Path $sm 'Open StoryFlow installation folder.lnk'));$i.TargetPath=$explorer;$i.Arguments=('\"'+$dest+'\"');$i.IconLocation=$exe;$i.Save();"
        L"$p=$ws.CreateShortcut((Join-Path $sm 'Open StoryFlow project data folder.lnk'));$p.TargetPath=$explorer;$p.Arguments=('\"'+$data+'\"');$p.IconLocation=$exe;$p.Save();"
        L"$desk=[Environment]::GetFolderPath('CommonDesktopDirectory');$d=$ws.CreateShortcut((Join-Path $desk 'StoryFlow Studio.lnk'));$d.TargetPath=$exe;$d.WorkingDirectory=$dest;$d.IconLocation=$exe;$d.Description='StoryFlow Studio by Rifat.Echo';$d.Save();"
        L"@('StoryFlow Studio 1.5.2','Author and publisher: Rifat.Echo','',('Application: '+$dest),('Executable: '+$exe),('Project data: '+$data),'','Uninstall: Windows Settings > Apps > Installed apps > StoryFlow Studio')|Set-Content -LiteralPath (Join-Path $dest 'INSTALL-LOCATION.txt') -Encoding UTF8;"
        L"if(($legacy -ne $dest)-and(Test-Path -LiteralPath $legacy)){Remove-Item -LiteralPath $legacy -Recurse -Force};"
        L"if($previous-and($previous-ne$dest)-and((Split-Path -Leaf $previous)-eq'StoryFlow Studio')-and(Test-Path -LiteralPath $previous)){Remove-Item -LiteralPath $previous -Recurse -Force};"
        L"Add-Content -LiteralPath $log -Value 'StoryFlow Studio Setup completed successfully.' -Encoding UTF8;Remove-Item -LiteralPath $zip -Force;Remove-Item -LiteralPath $stage -Recurse -Force;exit 0;"
        L"}catch{($_|Out-String)|Add-Content -LiteralPath $log -Encoding UTF8;exit 1}}\"");

    DWORD install_result = run_process_and_wait(powershell_command);
    SetEnvironmentVariableW(L"STORYFLOW_ZIP", NULL);
    SetEnvironmentVariableW(L"STORYFLOW_STAGE", NULL);
    SetEnvironmentVariableW(L"STORYFLOW_DEST", NULL);
    SetEnvironmentVariableW(L"STORYFLOW_DATA", NULL);
    SetEnvironmentVariableW(L"STORYFLOW_LEGACY", NULL);
    SetEnvironmentVariableW(L"STORYFLOW_PREVIOUS", NULL);
    SetEnvironmentVariableW(L"STORYFLOW_LOG", NULL);
    DeleteFileW(temp_zip);

    if (install_result != 0 || GetFileAttributesW(app_path) == INVALID_FILE_ATTRIBUTES) {
        DestroyWindow(setup_window);
        show_install_error(log_path, install_result);
        return 3;
    }
    if (!copy_native_uninstaller(uninstaller_path)) {
        DestroyWindow(setup_window);
        show_error(L"StoryFlow Studio Setup · Rifat.Echo", L"StoryFlow was installed, but its native uninstaller could not be created.", GetLastError());
        return 4;
    }
    if (!register_uninstaller(install_dir, payload_size)) {
        DestroyWindow(setup_window);
        show_error(L"StoryFlow Studio Setup · Rifat.Echo", L"StoryFlow was installed, but Windows could not register its uninstaller.", GetLastError());
        return 5;
    }
    RegDeleteTreeW(HKEY_CURRENT_USER, UNINSTALL_KEY);
    DeleteFileW(log_path);
    DestroyWindow(setup_window);

    wchar_t completed[10000];
    _snwprintf_s(completed, 10000, _TRUNCATE,
        L"StoryFlow Studio 1.5.2 by Rifat.Echo was installed successfully.\n\n"
        L"Application:\n%ls\n\nExecutable:\n%ls\n\nProject data:\n%ls\n\n"
        L"A native uninstaller is available in Windows Settings > Apps > Installed apps and in the Rifat.Echo Start Menu folder.\n\nStart StoryFlow Studio now?",
        install_dir, app_path, data_dir);
    int answer = MessageBoxW(NULL, completed, L"StoryFlow Studio · Rifat.Echo",
                             MB_YESNO | MB_ICONINFORMATION | MB_DEFBUTTON1);
    if (answer == IDYES) ShellExecuteW(NULL, L"open", app_path, NULL, install_dir, SW_SHOWNORMAL);
    return 0;
}

static wchar_t *command_arguments_from_windows(void) {
    wchar_t *cursor = GetCommandLineW();
    if (*cursor == L'\"') {
        ++cursor;
        while (*cursor && *cursor != L'\"') ++cursor;
        if (*cursor == L'\"') ++cursor;
    } else {
        while (*cursor && *cursor > L' ') ++cursor;
    }
    while (*cursor && *cursor <= L' ') ++cursor;
    return cursor;
}

void WINAPI wWinMainCRTStartup(void) {
    int exit_code = wWinMain(GetModuleHandleW(NULL), NULL,
                             command_arguments_from_windows(), SW_SHOWNORMAL);
    ExitProcess((UINT)exit_code);
}
