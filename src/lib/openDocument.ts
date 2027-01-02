import { getSignedDocumentUrl } from '../api';

// Reserve the tab during the tap. Mobile browsers can block window.open after await.
export async function openDocument(path: string) {
  const tab = window.open('about:blank', '_blank');
  if (!tab) throw new Error('Allow pop-ups to open this file.');
  tab.opener = null;
  try { tab.location.replace(await getSignedDocumentUrl(path)); }
  catch {
    tab.close();
    throw new Error('Unable to open the document. Try again.');
  }
}
