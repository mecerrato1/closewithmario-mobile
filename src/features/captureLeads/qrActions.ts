// Share, save and copy for the Capture Leads QR codes (the buyer sign-up QR and the Realtor QR).
// The PNG is built on the device and written to the app's own cache; it leaves the device only if
// the officer picks where to send it.
import { Platform, Share } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import * as Sharing from 'expo-sharing';
import { Directory, File as FSFile, Paths } from 'expo-file-system';
import { captureQrFileName, type CaptureQrKind } from './captureLeadsUi';
import { qrMatrix, qrPngBytes } from './qrCode';

function writeQrPng(link: string, kind: CaptureQrKind) {
  const file = new FSFile(Paths.cache, captureQrFileName(link, kind));
  if (file.exists) file.delete();
  file.create();
  file.write(qrPngBytes(qrMatrix(link)).bytes);
  return file;
}

export async function copyQrLink(link: string) {
  await Clipboard.setStringAsync(link);
}

/**
 * The share sheet with the QR picture and the link. Android's share sheet takes text or a file,
 * not both, so there it shares the link text; "Save image" covers the picture.
 */
export async function shareQr(input: { link: string; kind: CaptureQrKind; title: string; text: string }) {
  const message = `${input.text}\n${input.link}`;
  if (Platform.OS === 'ios') {
    const file = writeQrPng(input.link, input.kind);
    await Share.share({ url: file.uri, message }, { subject: input.title });
    return;
  }
  await Share.share({ message, title: input.title }, { dialogTitle: input.title });
}

/**
 * iOS: the share sheet with just the picture, which offers Save Image and Save to Files.
 * Android: the officer picks a folder and the PNG is written there.
 * Returns 'saved' only when the file was written (Android); iOS reports nothing back.
 */
export async function saveQr(link: string, kind: CaptureQrKind): Promise<'saved' | 'shown' | 'canceled'> {
  if (Platform.OS === 'android') {
    let folder: Awaited<ReturnType<typeof Directory.pickDirectoryAsync>>;
    try {
      folder = await Directory.pickDirectoryAsync();
    } catch {
      return 'canceled';
    }
    const target = folder.createFile(captureQrFileName(link, kind), 'image/png');
    target.write(qrPngBytes(qrMatrix(link)).bytes);
    return 'saved';
  }
  const file = writeQrPng(link, kind);
  await Sharing.shareAsync(file.uri, { mimeType: 'image/png', UTI: 'public.png' });
  return 'shown';
}
