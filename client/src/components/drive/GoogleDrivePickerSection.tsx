import React, { useState } from 'react';
import { toast } from 'sonner';
import {
  AlertTriangle,
  CheckCircle2,
  ExternalLink,
  FilePlus2,
  FolderOpen,
  LogOut,
  Trash2,
} from 'lucide-react';
import { useFirebase } from '../firebase/FirebaseProvider';
import { openGoogleDrivePicker, type PickedDriveFile } from '../../lib/googlePicker';
import { Badge, Button, Card, Skeleton } from '../ui/Primitives';
import { GoogleSignInButton } from '../ui/GoogleSignInButton';

interface GoogleDrivePickerSectionProps {
  onSelectForDms: (file: PickedDriveFile) => void;
}

function fmtBytes(bytes?: number): string {
  if (!bytes || bytes <= 0) return 'Google Drive';
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

export function GoogleDrivePickerSection({ onSelectForDms }: GoogleDrivePickerSectionProps) {
  const {
    firebaseUser,
    authReady,
    signingIn,
    workspaceAccessToken,
    signInWithGoogle,
    signOutFirebase,
  } = useFirebase();

  const [openingPicker, setOpeningPicker] = useState(false);
  const [pickedFiles, setPickedFiles] = useState<PickedDriveFile[]>([]);
  const [authNotice, setAuthNotice] = useState<string | null>(null);

  const isCheckingAuth = !authReady;
  const needsAuth = !firebaseUser || !workspaceAccessToken;

  const handleSignIn = async () => {
    setAuthNotice(null);
    try {
      await signInWithGoogle();
      toast.success('Connected to Google Drive Picker');
    } catch (err) {
      console.error('Google Picker sign-in failed:', err);
      setAuthNotice('Sign-in was canceled or blocked. Please allow pop-ups and try again.');
    }
  };

  const handleOpenPicker = async () => {
    if (!workspaceAccessToken) return;
    setOpeningPicker(true);
    try {
      const files = await openGoogleDrivePicker({
        accessToken: workspaceAccessToken,
        multiSelect: true,
        title: 'Select Hospital Documents from Google Drive',
      });
      if (files && files.length > 0) {
        setPickedFiles((prev) => {
          const byId = new Map<string, PickedDriveFile>();
          for (const item of [...files, ...prev]) {
            byId.set(item.id || item.url, item);
          }
          return Array.from(byId.values());
        });
        toast.success(`Selected ${files.length} file${files.length === 1 ? '' : 's'} from Google Drive`);
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to open Google Picker');
    } finally {
      setOpeningPicker(false);
    }
  };

  if (isCheckingAuth) {
    return (
      <Card className="p-5 rounded-[20px]">
        <Skeleton className="h-20 w-full rounded-[14px]" />
      </Card>
    );
  }

  return (
    <Card className="p-5 rounded-[20px] space-y-4">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex items-start gap-3">
          <div className="rounded-xl bg-[#CDEFE8] dark:bg-[#7FD1C3]/20 p-2.5 text-[#115E59] dark:text-[#7FD1C3] shrink-0">
            <FolderOpen className="h-5 w-5" />
          </div>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="text-base font-semibold text-[#232A3F] dark:text-[#EEF0F6]">
                Google Drive Picker
              </h2>
              <Badge tone={needsAuth ? 'neutral' : 'emerald'}>
                {needsAuth ? 'Sign-In Required' : 'Connected'}
              </Badge>
            </div>
            <p className="text-xs text-[#232A3F]/65 dark:text-[#EEF0F6]/65 mt-0.5">
              {needsAuth
                ? 'Sign in with Google to browse or upload files in your Google Drive and link them into the hospital document repository.'
                : `Signed in as ${firebaseUser.email || firebaseUser.displayName}. Pick existing Drive documents or upload new scans via Google Picker.`}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {needsAuth ? (
            <GoogleSignInButton onClick={handleSignIn} loading={signingIn} />
          ) : (
            <>
              <Button
                type="button"
                onClick={() => void handleOpenPicker()}
                disabled={openingPicker}
              >
                <FolderOpen className="h-4 w-4" />
                {openingPicker ? 'Opening Picker…' : 'Pick from Google Drive'}
              </Button>
              <Button
                type="button"
                variant="secondary"
                onClick={async () => {
                  setPickedFiles([]);
                  await signOutFirebase();
                  toast.success('Disconnected Google account');
                }}
              >
                <LogOut className="h-4 w-4" />
                Disconnect
              </Button>
            </>
          )}
        </div>
      </div>

      {authNotice && (
        <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 dark:border-amber-900/60 dark:bg-amber-950/40 px-3 py-2 text-xs text-amber-800 dark:text-amber-200">
          <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
          <span>{authNotice}</span>
        </div>
      )}

      {!needsAuth && pickedFiles.length === 0 && (
        <div className="rounded-[14px] border border-dashed border-[#232A3F]/15 dark:border-[#EEF0F6]/15 px-4 py-5 text-center text-xs text-[#232A3F]/60 dark:text-[#EEF0F6]/60">
          No Google Drive files picked in this session yet. Click <strong>Pick from Google Drive</strong> to select clinical reports, consent PDFs, or SOPs.
        </div>
      )}

      {!needsAuth && pickedFiles.length > 0 && (
        <div className="space-y-2">
          <div className="flex items-center justify-between text-xs text-[#232A3F]/65 dark:text-[#EEF0F6]/65">
            <span className="inline-flex items-center gap-1.5 font-medium">
              <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
              Picked Google Drive Files ({pickedFiles.length})
            </span>
            <button
              type="button"
              onClick={() => setPickedFiles([])}
              className="text-rose-600 dark:text-rose-400 hover:underline"
            >
              Clear Tray
            </button>
          </div>
          <div className="grid sm:grid-cols-2 gap-2.5">
            {pickedFiles.map((file) => (
              <div
                key={file.id || file.url}
                className="rounded-[14px] border border-[#232A3F]/10 dark:border-[#EEF0F6]/10 bg-[#F6F3EC]/55 dark:bg-[#141824]/60 p-3 flex items-center justify-between gap-3"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  {file.iconUrl ? (
                    <img src={file.iconUrl} alt="" className="h-5 w-5 shrink-0" />
                  ) : (
                    <FolderOpen className="h-4 w-4 shrink-0 text-teal-600" />
                  )}
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-[#232A3F] dark:text-[#EEF0F6] truncate">
                      {file.name}
                    </p>
                    <p className="text-[11px] text-[#232A3F]/55 dark:text-[#EEF0F6]/55 truncate">
                      {fmtBytes(file.sizeBytes)} · {file.mimeType}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  {file.url && (
                    <a
                      href={file.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="p-1.5 rounded-lg text-[#232A3F]/65 dark:text-[#EEF0F6]/65 hover:bg-white dark:hover:bg-[#1D2334]"
                      title="Open in Google Drive"
                    >
                      <ExternalLink className="h-3.5 w-3.5" />
                    </a>
                  )}
                  <Button
                    type="button"
                    variant="secondary"
                    className="text-xs px-2.5 py-1"
                    onClick={() => onSelectForDms(file)}
                  >
                    <FilePlus2 className="h-3.5 w-3.5" />
                    Register
                  </Button>
                  <button
                    type="button"
                    onClick={() => setPickedFiles((prev) => prev.filter((f) => f.id !== file.id))}
                    className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600"
                    title="Remove from tray"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </Card>
  );
}
