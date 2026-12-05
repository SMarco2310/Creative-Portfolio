import { useCallback, useEffect, useMemo, useState, useRef } from 'react';
import { useQuery, useMutation } from 'convex/react';
import { api } from '../../convex/_generated/api';
import { useNavigate } from 'react-router-dom';
import { supportsWideColor } from '../lib/imageVariants';
import {
  downloadOriginal,
  needsOptimising,
  optimiseAndUploadVariants,
  thumbnailUrl,
  uploadBlob,
} from '../lib/photoUpload';
import { friendlyError } from '../lib/errors';
import { CategoryManager } from '../components/admin/CategoryManager';
import { CategoryPills } from '../components/admin/CategoryPills';
import { useOptimiseQueue } from '../components/admin/useOptimiseQueue';

const canDoWideColor = supportsWideColor();

/** Short badge for a photo's optimisation state, or null when it's done. */
function optimisationLabel(img) {
  if (!img.variants?.length) return 'Not optimised';
  if (canDoWideColor && img.variantColorSpace !== 'display-p3') return 'Standard colour';
  return null;
}

function describeStatus(status) {
  if (!status) return null;
  if (status.state === 'queued') return 'Waiting…';
  if (status.state === 'working') return `Working: ${status.step}…`;
  if (status.state === 'done') return `✓ Optimised (${status.seconds}s)`;
  return `✗ ${status.error}`;
}

export default function Admin() {
  const navigate = useNavigate();
  const token = localStorage.getItem('admin_token') ?? '';

  const isAuthenticated = useQuery(api.auth.validateSession, { token });
  const logout = useMutation(api.auth.logout);

  const images = useQuery(api.images.listImages) ?? [];
  const generateUploadUrl = useMutation(api.images.generateUploadUrl);
  const saveImage = useMutation(api.images.saveImage);
  const deleteImage = useMutation(api.images.deleteImage);
  const toggleStar = useMutation(api.images.toggleStar);
  const moveImage = useMutation(api.images.moveImage);
  const setOptimised = useMutation(api.images.setOptimised);
  const setImageCategories = useMutation(api.categories.setImageCategories);
  const moveImageInCategory = useMutation(api.categories.moveImageInCategory);
  const updateCategory = useMutation(api.categories.updateCategory);

  const categories = useQuery(api.categories.listCategories) ?? [];
  // '' = all photos (home page order); otherwise a category slug, whose photos
  // are shown and reordered in that category's own order.
  const [filterSlug, setFilterSlug] = useState('');
  const activeCategory = categories.find((category) => category.slug === filterSlug) ?? null;
  const categoryView = useQuery(
    api.categories.getCategory,
    activeCategory ? { slug: activeCategory.slug } : 'skip',
  );
  const [uploadCategoryIds, setUploadCategoryIds] = useState([]);
  const getUploadUrl = () => generateUploadUrl({ token });

  const [uploading, setUploading] = useState(false);
  const [selectedFiles, setSelectedFiles] = useState([]);
  const [previewUrls, setPreviewUrls] = useState([]);
  const [fullscreenImage, setFullscreenImage] = useState(null);
  const [toastMessage, setToastMessage] = useState(null);
  // Optimistic order after a drag, shown until the server's new order arrives.
  const [pendingOrder, setPendingOrder] = useState(null);
  // Photos ticked for optimisation (ids).
  const [optimiseSelection, setOptimiseSelection] = useState(() => new Set());
  // Persistent status while a long batch runs (toasts disappear after 4s).
  const [progress, setProgress] = useState(null);

  const dragItem = useRef();
  const dragOverItem = useRef();

  // Redirect if session is invalid (null = still loading, false = not authed)
  useEffect(() => {
    if (isAuthenticated === false) {
      navigate('/login');
    }
  }, [isAuthenticated, navigate]);

  const imagesById = useMemo(() => new Map(images.map((img) => [img._id, img])), [images]);

  // The list the grid shows: everything in home-page order, or one category
  // in its own order (rows come from listImages so they carry categoryIds).
  const serverOrder = useMemo(() => {
    if (!activeCategory) return [...images].sort((a, b) => a.sortOrder - b.sortOrder);
    return (categoryView?.images ?? []).map((row) => imagesById.get(row._id)).filter(Boolean);
  }, [activeCategory, categoryView, images, imagesById]);

  // Drop the optimistic order once fresh data arrives or the view changes.
  useEffect(() => setPendingOrder(null), [serverOrder]);

  const showToast = (message) => {
    setToastMessage(message);
    setTimeout(() => setToastMessage(null), 4000);
  };

  const dragStart = (e, position) => { dragItem.current = position; };
  const dragEnter = (e, position) => { dragOverItem.current = position; };

  const drop = async () => {
    if (dragItem.current == null || dragOverItem.current == null) return;
    const from = dragItem.current;
    const to = dragOverItem.current;
    dragItem.current = null;
    dragOverItem.current = null;
    if (from === to) return;

    const copy = [...displayImages];
    const [dragged] = copy.splice(from, 1);
    copy.splice(to, 0, dragged);
    setPendingOrder(copy);
    const before = copy[to - 1];
    const after = copy[to + 1];
    try {
      // Only the moved photo is saved, positioned between its new neighbours.
      if (activeCategory) {
        await moveImageInCategory({
          categoryId: activeCategory._id,
          imageId: dragged._id,
          ...(before ? { beforeImageId: before._id } : {}),
          ...(after ? { afterImageId: after._id } : {}),
          token,
        });
      } else {
        await moveImage({
          id: dragged._id,
          ...(before ? { beforeId: before._id } : {}),
          ...(after ? { afterId: after._id } : {}),
          token,
        });
      }
      showToast(activeCategory ? `Order saved in ${activeCategory.name}.` : 'Order saved!');
    } catch (err) {
      setPendingOrder(null);
      showToast('Failed to save order: ' + friendlyError(err));
    }
  };

  const handleFileSelect = (event) => {
    const files = Array.from(event.target.files);
    if (!files.length) return;
    setSelectedFiles(files);
    setPreviewUrls(files.map((f) => URL.createObjectURL(f)));
  };

  // Each file is resized BEFORE anything is uploaded, so an unreadable file
  // (e.g. HEIC) is skipped without leaving a half-uploaded photo behind.
  // One bad file never stops the rest of the batch.
  const uploadAll = async () => {
    setUploading(true);
    const failures = [];
    for (const [index, file] of selectedFiles.entries()) {
      setProgress(`Optimising and uploading ${index + 1} of ${selectedFiles.length}: ${file.name}`);
      try {
        const optimised = await optimiseAndUploadVariants(file, getUploadUrl);
        const storageId = await uploadBlob(getUploadUrl, file);
        const imageId = await saveImage({ storageId, fileName: file.name, ...optimised, token });
        if (uploadCategoryIds.length) {
          await setImageCategories({ imageId, categoryIds: uploadCategoryIds, token });
        }
      } catch (error) {
        failures.push(`${file.name}: ${error.message}`);
      }
    }
    setProgress(null);
    setUploading(false);
    setSelectedFiles([]);
    setPreviewUrls([]);
    setUploadCategoryIds([]);
    if (failures.length) {
      alert(`${failures.length} of ${selectedFiles.length} could not be uploaded:\n\n${failures.join('\n')}`);
    } else {
      showToast('Upload successful!');
    }
  };

  const toOptimise = images.filter((img) => needsOptimising(img, canDoWideColor));

  // Optimise one existing photo: download its original, make web versions,
  // save them. Each step is reported so a failure says exactly where it broke.
  const optimiseOne = useCallback(
    async (img, report) => {
      report('downloading the original');
      const original = await downloadOriginal(img.url);
      const optimised = await optimiseAndUploadVariants(
        original,
        () => generateUploadUrl({ token }),
        { onStep: report },
      );
      report('saving');
      await setOptimised({ id: img._id, ...optimised, token });
    },
    [generateUploadUrl, setOptimised, token],
  );
  const queue = useOptimiseQueue(optimiseOne);
  const optimising = queue.running;

  const toggleOptimiseSelection = (id) => {
    setOptimiseSelection((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  // Runs the ticked photos in the order they appear in the grid.
  const optimiseSelected = async () => {
    const items = displayImages.filter((img) => optimiseSelection.has(img._id));
    const hidden = images.filter(
      (img) => optimiseSelection.has(img._id) && !items.some((shown) => shown._id === img._id),
    );
    const summary = await queue.run([...items, ...hidden]);

    // Keep failed and skipped photos ticked so "Optimise selected" retries them.
    setOptimiseSelection((current) => {
      const next = new Set(current);
      for (const img of summary.done) next.delete(img._id);
      return next;
    });

    const parts = [`${summary.done.length} optimised`];
    if (summary.failed.length) parts.push(`${summary.failed.length} failed`);
    if (summary.skipped.length) parts.push(`${summary.skipped.length} skipped (stopped)`);
    if (summary.failed.length) {
      alert(
        `${parts.join(', ')}.\n\nFailed photos stay selected; their cards show why.\n\n` +
          summary.failed.map(({ item, error }) => `${item.fileName}: ${error}`).join('\n'),
      );
    } else {
      showToast(parts.join(', ') + '.');
    }
  };

  const cancelUpload = () => { setSelectedFiles([]); setPreviewUrls([]); setUploadCategoryIds([]); };

  const handleSetCategories = async (img, categoryIds) => {
    try { await setImageCategories({ imageId: img._id, categoryIds, token }); }
    catch (error) { showToast('Failed to update categories: ' + friendlyError(error)); }
  };

  const handleSetCover = async (img) => {
    const isCover = activeCategory.coverImageId === img._id;
    try {
      await updateCategory({ id: activeCategory._id, coverImageId: isCover ? null : img._id, token });
      showToast(isCover ? 'Cover reset to the first photo.' : `Cover set for ${activeCategory.name}.`);
    } catch (error) { showToast('Failed to set cover: ' + friendlyError(error)); }
  };

  const handleDelete = async (id) => {
    try { await deleteImage({ id, token }); }
    catch (error) { alert(error.message); }
  };

  const handleToggleStar = async (img) => {
    try {
      showToast(img.starred ? 'Un-starring...' : 'Starring...');
      await toggleStar({ id: img._id, token });
      showToast(img.starred ? 'Removed from favorites.' : 'Added to favorites! It will appear first.');
    } catch (error) { showToast('Failed to update: ' + error.message); }
  };

  const handleLogout = async () => {
    await logout({ token });
    localStorage.removeItem('admin_token');
    navigate('/login');
  };

  const displayImages = pendingOrder ?? serverOrder;

  // Show nothing while session check is in-flight
  if (isAuthenticated === undefined || isAuthenticated === false) return null;

  return (
    <div style={styles.container}>
      <header style={styles.header}>
        <h1 style={styles.title}>Portfolio Admin</h1>
        <button onClick={handleLogout} style={styles.logoutBtn}>Logout</button>
      </header>

      <section style={styles.uploadSection}>
        {selectedFiles.length === 0 ? (
          <label style={styles.uploadBtn}>
            Select Pictures
            <input type="file" accept="image/*" multiple onChange={handleFileSelect} disabled={uploading} style={{ display: 'none' }} />
          </label>
        ) : (
          <div style={styles.previewContainer}>
            <h3 style={styles.previewTitle}>Selected Files ({selectedFiles.length})</h3>
            <div style={styles.previewGrid}>
              {previewUrls.map((url, i) => (
                <img key={i} src={url} alt="preview" style={{ ...styles.previewImage, cursor: 'pointer' }} onClick={() => setFullscreenImage(url)} />
              ))}
            </div>
            {categories.length > 0 && (
              <div style={styles.uploadCategories}>
                <span style={styles.label}>Add these photos to:</span>
                <CategoryPills
                  categories={categories}
                  selectedIds={uploadCategoryIds}
                  onChange={setUploadCategoryIds}
                  disabled={uploading}
                />
              </div>
            )}
            <div style={styles.previewActions}>
              <button onClick={uploadAll} disabled={uploading || optimising} style={styles.uploadBtn}>
                {uploading ? (
                  <span style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', justifyContent: 'center' }}>
                    <svg width="16" height="16" viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg" style={{ animation: 'spin 1s linear infinite' }}>
                      <style>{`@keyframes spin { 100% { transform: rotate(360deg); } }`}</style>
                      <path d="M12,4V2A10,10 0 0,0 2,12H4A8,8 0 0,1 12,4Z" fill="currentColor" />
                    </svg>
                    Uploading...
                  </span>
                ) : 'Confirm Upload'}
              </button>
              <button onClick={cancelUpload} disabled={uploading} style={styles.cancelBtn}>Cancel</button>
            </div>
          </div>
        )}
      </section>

      {!canDoWideColor && (
        <p style={styles.notice}>
          This browser can't keep wide colour (Display P3) when resizing, so web versions made here
          will look slightly duller. Originals are always kept untouched. For best colour, upload from
          Chrome or Edge, or open this page there later and run "Optimise photos" to redo them.
        </p>
      )}

      {(toOptimise.length > 0 || optimiseSelection.size > 0 || optimising) && (
        <section style={styles.optimisePanel} aria-label="Optimise photos">
          <p style={styles.optimiseText}>
            {toOptimise.length > 0
              ? `${toOptimise.length} photo${toOptimise.length === 1 ? '' : 's'} not optimised yet. `
              : ''}
            Tick photos below, then optimise them. Photos are processed one at a time; large ones
            can take a minute each.
          </p>
          <div style={styles.optimiseActions}>
            <button
              onClick={() => setOptimiseSelection(new Set(toOptimise.map((img) => img._id)))}
              disabled={optimising || toOptimise.length === 0}
              style={styles.cancelBtn}
            >
              Select all not optimised ({toOptimise.length})
            </button>
            <button
              onClick={() => setOptimiseSelection(new Set())}
              disabled={optimising || optimiseSelection.size === 0}
              style={styles.cancelBtn}
            >
              Clear selection
            </button>
            {optimising ? (
              <button onClick={queue.stop} style={styles.uploadBtn}>
                Stop after current photo
              </button>
            ) : (
              <button
                onClick={optimiseSelected}
                disabled={uploading || optimiseSelection.size === 0}
                style={{ ...styles.uploadBtn, ...(optimiseSelection.size === 0 ? styles.disabledBtn : null) }}
              >
                Optimise selected ({optimiseSelection.size})
              </button>
            )}
          </div>
        </section>
      )}

      <CategoryManager categories={categories} token={token} notify={showToast} />

      <div style={styles.filterRow}>
        <label style={styles.label} htmlFor="admin-filter">Showing:</label>
        <select
          id="admin-filter"
          value={filterSlug}
          onChange={(e) => setFilterSlug(e.target.value)}
          style={styles.select}
        >
          <option value="">All photos ({images.length}), home page order</option>
          {categories.map((category) => (
            <option key={category._id} value={category.slug}>
              {category.name} ({category.count})
            </option>
          ))}
        </select>
        <span style={styles.hintText}>
          {activeCategory
            ? `Drag to reorder within ${activeCategory.name}. This doesn't change the home page.`
            : 'Drag to reorder the home page. Starred photos always come first.'}
        </span>
      </div>

      {activeCategory && categoryView !== undefined && displayImages.length === 0 && (
        <p style={styles.hintText}>
          No photos in {activeCategory.name} yet. Switch to "All photos" and tick {activeCategory.name} on the photos you want here.
        </p>
      )}

      <div style={styles.gallery}>
        {displayImages.map((img, index) => (
          <div key={img._id} style={{ ...styles.card, cursor: 'grab' }}
            draggable
            onDragStart={(e) => dragStart(e, index)}
            onDragEnter={(e) => dragEnter(e, index)}
            onDragEnd={drop}
            onDragOver={(e) => e.preventDefault()}
          >
            <div style={styles.optimiseRow}>
              <label style={styles.checkLabel}>
                <input
                  type="checkbox"
                  checked={optimiseSelection.has(img._id)}
                  disabled={optimising}
                  onChange={() => toggleOptimiseSelection(img._id)}
                />
                Optimise
              </label>
              {optimisationLabel(img) && <span style={styles.badge}>{optimisationLabel(img)}</span>}
            </div>
            <img src={thumbnailUrl(img)} alt={img.fileName} loading="lazy" style={{ ...styles.image, cursor: 'pointer' }} onClick={() => setFullscreenImage(img.variants?.at(-1)?.url ?? img.url)} />
            {queue.statuses[img._id] && (
              <p
                role="status"
                style={{
                  ...styles.cardStatus,
                  color: queue.statuses[img._id].state === 'failed' ? '#9b2c1f' : '#5d5850',
                }}
              >
                {describeStatus(queue.statuses[img._id])}
              </p>
            )}
            <div style={styles.cardActions}>
              <button onClick={() => handleToggleStar(img)} style={{ ...styles.actionBtn, background: img.starred ? '#1a1a1a' : 'transparent', color: img.starred ? '#fff' : '#1a1a1a' }}>
                {img.starred ? '★ Starred' : '☆ Star'}
              </button>
              <button onClick={() => handleDelete(img._id)} style={{ ...styles.actionBtn, background: '#1a1a1a', color: '#fff' }}>Delete</button>
            </div>
            {activeCategory && (
              <button
                onClick={() => handleSetCover(img)}
                style={{ ...styles.actionBtn, width: '100%', marginTop: '0.5rem', flex: 'none' }}
              >
                {activeCategory.coverImageId === img._id ? '✓ Cover (click to reset)' : 'Set as cover'}
              </button>
            )}
            <div style={styles.cardCategories}>
              <CategoryPills
                categories={categories}
                selectedIds={img.categoryIds ?? []}
                onChange={(ids) => handleSetCategories(img, ids)}
              />
            </div>
          </div>
        ))}
      </div>

      {fullscreenImage && (
        <div style={styles.lightbox} onClick={() => setFullscreenImage(null)}>
          <img src={fullscreenImage} alt="fullscreen preview" style={styles.lightboxImg} />
        </div>
      )}
      {(progress || toastMessage) && <div style={styles.toast} role="status">{progress ?? toastMessage}</div>}
    </div>
  );
}

const styles = {
  container: { padding: '2rem', fontFamily: '"Courier New", Courier, monospace', backgroundColor: '#fbfaf7', minHeight: '100vh' },
  header: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '2rem', borderBottom: '1px solid #ddd', paddingBottom: '1rem' },
  title: { margin: 0, color: '#1a1a1a', fontWeight: '300' },
  logoutBtn: { padding: '0.5rem 1rem', background: 'transparent', border: '1px solid #1a1a1a', cursor: 'pointer', fontFamily: 'inherit' },
  uploadSection: { marginBottom: '2rem' },
  uploadBtn: { display: 'inline-block', padding: '0.8rem 1.5rem', backgroundColor: '#1a1a1a', color: '#fff', cursor: 'pointer', border: 'none' },
  gallery: { display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(200px, 1fr))', gap: '1.5rem' },
  card: { border: '1px solid #ddd', padding: '0.5rem', background: '#fff', display: 'flex', flexDirection: 'column', alignItems: 'center' },
  image: { width: '100%', height: '200px', objectFit: 'cover', marginBottom: '1rem' },
  cardActions: { display: 'flex', gap: '0.5rem', width: '100%' },
  actionBtn: { flex: 1, border: '1px solid #1a1a1a', padding: '0.5rem', cursor: 'pointer', fontFamily: 'inherit', textAlign: 'center' },
  previewContainer: { padding: '1.5rem', background: '#fff', border: '1px solid #ddd', marginBottom: '2rem' },
  previewTitle: { margin: '0 0 1rem 0', fontSize: '1.2rem', color: '#1a1a1a' },
  previewGrid: { display: 'flex', gap: '1rem', flexWrap: 'wrap', marginBottom: '1.5rem' },
  previewImage: { width: '100px', height: '100px', objectFit: 'cover', border: '1px solid #eee' },
  previewActions: { display: 'flex', gap: '1rem' },
  cancelBtn: { display: 'inline-block', padding: '0.8rem 1.5rem', backgroundColor: '#fff', color: '#1a1a1a', border: '1px solid #1a1a1a', cursor: 'pointer', fontFamily: 'inherit' },
  lightbox: { position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(26, 26, 26, 0.95)', display: 'flex', justifyContent: 'center', alignItems: 'center', zIndex: 1000, cursor: 'pointer' },
  lightboxImg: { maxWidth: '90%', maxHeight: '90%', objectFit: 'contain' },
  notice: { margin: '0 0 1.5rem', padding: '1rem', border: '1px solid #d9c9a8', background: '#fbf4e4', color: '#5a4a2a', lineHeight: 1.5, maxWidth: '60rem' },
  label: { fontSize: '0.85rem', color: '#1a1a1a' },
  hintText: { fontSize: '0.8rem', color: '#7a766f' },
  select: { padding: '0.5rem', fontFamily: 'inherit', border: '1px solid #cfc9be', background: '#fff' },
  filterRow: { display: 'flex', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap', marginBottom: '1.25rem' },
  uploadCategories: { display: 'grid', gap: '0.5rem', marginBottom: '1.5rem' },
  cardCategories: { width: '100%', marginTop: '0.6rem' },
  optimisePanel: { marginBottom: '2rem', padding: '1rem 1.25rem', border: '1px solid #ddd', background: '#fff', maxWidth: '60rem' },
  optimiseText: { margin: '0 0 0.75rem', fontSize: '0.85rem', color: '#5d5850', lineHeight: 1.5 },
  optimiseActions: { display: 'flex', gap: '0.5rem', flexWrap: 'wrap' },
  disabledBtn: { opacity: 0.4, cursor: 'default' },
  optimiseRow: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', width: '100%', marginBottom: '0.5rem', gap: '0.5rem' },
  checkLabel: { display: 'flex', alignItems: 'center', gap: '0.35rem', fontSize: '0.78rem', cursor: 'pointer' },
  badge: { fontSize: '0.68rem', padding: '0.15rem 0.45rem', background: '#fbf4e4', border: '1px solid #e3d3ad', color: '#6a5526' },
  cardStatus: { margin: '-0.5rem 0 0.75rem', width: '100%', fontSize: '0.75rem', lineHeight: 1.4, wordBreak: 'break-word' },
  toast: { position: 'fixed', bottom: '2rem', left: '50%', transform: 'translateX(-50%)', backgroundColor: '#1a1a1a', color: '#fff', padding: '1rem 2rem', borderRadius: '4px', boxShadow: '0 4px 12px rgba(0,0,0,0.15)', zIndex: 2000 },
};
