import { uploadManager } from '#lib/managers/upload-manager.svelte.ts';
import { uploadAssetsStore } from '#lib/stores/upload.ts';
import { UploadState } from '#lib/types.ts';
import { uploadRequest } from '#lib/utils.ts';
import { test } from '#test/unit/fixtures.ts';
import { setPage } from '#test/unit/mocks/app-state.svelte.ts';
import { AssetMediaStatus, AssetVisibility } from '@immich/sdk';
import { get } from 'svelte/store';
import { expect, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import UploadAssetPreview from '../UploadAssetPreview.svelte';
import DragAndDropUploadOverlay from './DragAndDropUploadOverlay.svelte';

vi.mock('#lib/utils.ts', { spy: true });

const archive = '/(user)/archive/[[photos=photos]]/[[assetId=id]]';
const photos = '/(user)/photos/[[assetId=id]]';
const request = vi.mocked(uploadRequest);

test.beforeEach(async () => {
  vi.spyOn(uploadManager, 'getExtensions').mockReturnValue(['.jpg']);
  request.mockClear().mockResolvedValue({
    status: 201,
    data: { id: crypto.randomUUID(), status: AssetMediaStatus.Created },
  });
  await render(DragAndDropUploadOverlay);
});

test.afterEach(() => {
  uploadAssetsStore.reset();
});

function transferPhoto(action: 'paste' | 'drop') {
  const transfer = new DataTransfer();
  transfer.items.add(new File(['content'], 'photo.jpg', { type: 'image/jpeg' }));
  const event =
    action === 'paste'
      ? new ClipboardEvent('paste', { clipboardData: transfer, bubbles: true })
      : new DragEvent('drop', { dataTransfer: transfer, bubbles: true });
  document.body.dispatchEvent(event);
}

for (const [route, visibility] of [
  [archive, AssetVisibility.Archive],
  ['/(user)/locked/[[photos=photos]]/[[assetId=id]]', AssetVisibility.Locked],
  [photos, null],
] as const) {
  for (const action of ['paste', 'drop'] as const) {
    test(`${action} on ${route} sends the expected upload visibility`, async () => {
      setPage({ route: { id: route } });
      transferPhoto(action);

      await expect.poll(() => request.mock.calls).toHaveLength(1);
      expect(request.mock.calls[0][0].data.get('visibility')).toBe(visibility);
    });
  }
}

test('retrying an archive upload from Photos keeps it archived', async ({ logger }) => {
  request.mockRejectedValueOnce(new Error('Upload failed'));
  setPage({ route: { id: archive } });
  transferPhoto('drop');
  await expect.poll(() => get(uploadAssetsStore)[0]?.state).toBe(UploadState.ERROR);
  expect(logger.error).toHaveBeenCalledWith(/Upload failed/);

  setPage({ route: { id: photos } });
  const { container } = await render(UploadAssetPreview, { uploadAsset: get(uploadAssetsStore)[0] });
  container.querySelector('button')!.click();

  await expect.poll(() => request.mock.calls).toHaveLength(2);
  expect(request.mock.calls[1][0].data.get('visibility')).toBe(AssetVisibility.Archive);
});
