/** Makes a phone photo small enough to send on a weak signal. Location data inside the photo is removed. */
export async function smallPhoto(file: File, most = 440000): Promise<string> {
  if (!file.type.startsWith('image/')) throw new Error('Choose a photo.');
  const url = URL.createObjectURL(file);
  try {
    const image = new Image(); image.src = url;
    await image.decode().catch(() => { throw new Error('This photo cannot be opened. Choose a JPG or PNG photo.'); });
    for (const [size, quality] of [[1280, 0.75], [1024, 0.65], [800, 0.6], [640, 0.5]]) {
      const scale = Math.min(1, size / Math.max(image.naturalWidth, image.naturalHeight)), canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(image.naturalWidth * scale)); canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
      const pen = canvas.getContext('2d')!; pen.fillStyle = '#fff'; pen.fillRect(0, 0, canvas.width, canvas.height); pen.drawImage(image, 0, 0, canvas.width, canvas.height);
      const text = canvas.toDataURL('image/jpeg', quality);
      if (text.length <= most) return text;
    }
    throw new Error('This photo is too large. Take it again from closer.');
  } finally { URL.revokeObjectURL(url); }
}
