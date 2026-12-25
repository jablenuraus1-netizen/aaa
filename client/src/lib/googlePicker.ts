export interface PickedDriveFile {
  id: string;
  name: string;
  mimeType: string;
  url: string;
  iconUrl?: string;
  sizeBytes?: number;
}

interface GooglePickerDocument {
  id?: string;
  name?: string;
  mimeType?: string;
  url?: string;
  iconUrl?: string;
  sizeBytes?: number;
}

interface GooglePickerResponse {
  action: string;
  docs?: GooglePickerDocument[];
}

interface GooglePickerInstance {
  setVisible: (visible: boolean) => void;
}

interface GooglePickerBuilderInstance {
  addView: (view: unknown) => GooglePickerBuilderInstance;
  enableFeature: (feature: unknown) => GooglePickerBuilderInstance;
  setOAuthToken: (token: string) => GooglePickerBuilderInstance;
  setCallback: (cb: (data: GooglePickerResponse) => void) => GooglePickerBuilderInstance;
  setOrigin: (origin: string) => GooglePickerBuilderInstance;
  setTitle: (title: string) => GooglePickerBuilderInstance;
  build: () => GooglePickerInstance;
}

declare global {
  interface Window {
    gapi?: {
      load: (libraries: string, callbackOrOptions: (() => void) | { callback: () => void; onerror?: () => void }) => void;
    };
    google?: {
      picker?: {
        PickerBuilder: new () => GooglePickerBuilderInstance;
        DocsUploadView: new () => unknown;
        ViewId: {
          DOCS: unknown;
        };
        Feature?: {
          MULTISELECT_ENABLED?: unknown;
        };
        Action: {
          PICKED: string;
          CANCEL: string;
        };
      };
    };
  }
}

let pickerLoaderPromise: Promise<void> | null = null;

export function loadGooglePickerApi(): Promise<void> {
  if (window.google?.picker?.PickerBuilder) {
    return Promise.resolve();
  }
  if (pickerLoaderPromise) {
    return pickerLoaderPromise;
  }

  pickerLoaderPromise = new Promise<void>((resolve, reject) => {
    const loadPickerModule = () => {
      if (!window.gapi?.load) {
        pickerLoaderPromise = null;
        reject(new Error('Google API script loaded without gapi.load support.'));
        return;
      }
      window.gapi.load('picker', {
        callback: () => {
          if (window.google?.picker?.PickerBuilder) {
            resolve();
          } else {
            pickerLoaderPromise = null;
            reject(new Error('Google Picker library failed to initialize.'));
          }
        },
        onerror: () => {
          pickerLoaderPromise = null;
          reject(new Error('Failed to load Google Picker module.'));
        },
      });
    };

    if (window.gapi?.load) {
      loadPickerModule();
      return;
    }

    const existing = document.querySelector<HTMLScriptElement>('script[src="https://apis.google.com/js/api.js"]');
    if (existing) {
      existing.addEventListener('load', loadPickerModule, { once: true });
      existing.addEventListener(
        'error',
        () => {
          pickerLoaderPromise = null;
          reject(new Error('Failed to load Google API client script.'));
        },
        { once: true },
      );
      return;
    }

    const script = document.createElement('script');
    script.src = 'https://apis.google.com/js/api.js';
    script.async = true;
    script.defer = true;
    script.onload = loadPickerModule;
    script.onerror = () => {
      pickerLoaderPromise = null;
      reject(new Error('Failed to load Google API client script.'));
    };
    document.head.appendChild(script);
  });

  return pickerLoaderPromise;
}

export async function openGoogleDrivePicker(options: {
  accessToken: string;
  multiSelect?: boolean;
  title?: string;
}): Promise<PickedDriveFile[] | null> {
  if (!options.accessToken) {
    throw new Error('Please sign in with Google before opening Google Picker.');
  }

  await loadGooglePickerApi();

  const pickerApi = window.google?.picker;
  if (!pickerApi) {
    throw new Error('Google Picker is unavailable right now.');
  }

  const pickerOrigin =
    window.location.ancestorOrigins && window.location.ancestorOrigins.length > 0
      ? window.location.ancestorOrigins[window.location.ancestorOrigins.length - 1]
      : window.location.origin;

  return new Promise<PickedDriveFile[] | null>((resolve) => {
    const builder = new pickerApi.PickerBuilder()
      .addView(pickerApi.ViewId.DOCS)
      .addView(new pickerApi.DocsUploadView())
      .setOAuthToken(options.accessToken)
      .setOrigin(pickerOrigin)
      .setCallback((data: GooglePickerResponse) => {
        if (data.action === pickerApi.Action.PICKED) {
          const files: PickedDriveFile[] = (data.docs ?? []).map((doc) => ({
            id: String(doc.id ?? ''),
            name: String(doc.name ?? 'Google Drive File'),
            mimeType: String(doc.mimeType ?? 'application/octet-stream'),
            url: String(doc.url ?? (doc.id ? `https://drive.google.com/file/d/${doc.id}/view` : '')),
            iconUrl: doc.iconUrl,
            sizeBytes: typeof doc.sizeBytes === 'number' ? doc.sizeBytes : undefined,
          }));
          resolve(files);
        } else if (data.action === pickerApi.Action.CANCEL) {
          resolve(null);
        }
      });

    if (options.title) {
      builder.setTitle(options.title);
    }
    if (options.multiSelect && pickerApi.Feature?.MULTISELECT_ENABLED) {
      builder.enableFeature(pickerApi.Feature.MULTISELECT_ENABLED);
    }

    const picker = builder.build();
    picker.setVisible(true);
  });
}
