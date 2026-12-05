export async function uploadDraft(api, path, files) {
  if (!files.length) return {};
  const draft = await api(path + '/upload-draft', {
    method: 'POST', body: { files: files.map(file => ({ name: file.name, mime: file.type, size: file.size })) },
  });
  for (const [index, file] of files.entries()) {
    const body = new FormData();
    body.append('cacheControl', '60');
    body.append('', file);
    const response = await fetch(draft.urls[index], { method: 'PUT', body, credentials: 'omit' });
    if (!response.ok) throw new Error('Could not upload ' + file.name + '. Check the file type and size, then try again.');
  }
  return { draftId: draft.draftId };
}
