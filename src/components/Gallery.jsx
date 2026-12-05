import { useEffect, useState } from "react";
import { DEFAULT_PLACEHOLDER } from "../lib/placeholder";
import { GALLERY_SIZES, toDisplayImage } from "../lib/responsiveImage";
import { useProgressiveList } from "../hooks/useProgressiveList";
import { useInfiniteScroll } from "../hooks/useInfiniteScroll";

const CARD_SHAPES = ["card-square", "card-tall", "card-vertical", "card-landscape", "card-portrait"];
const SKELETON_COUNT = 6;
const PAGE_SIZE = 6;
const SINGLE_COLUMN_MAX = 1024;

export function useIsSingleColumn() {
  const [isSingleColumn, setIsSingleColumn] = useState(
    () => window.innerWidth <= SINGLE_COLUMN_MAX,
  );
  useEffect(() => {
    const handleResize = () => setIsSingleColumn(window.innerWidth <= SINGLE_COLUMN_MAX);
    window.addEventListener("resize", handleResize);
    return () => window.removeEventListener("resize", handleResize);
  }, []);
  return isSingleColumn;
}

/**
 * Lays items out in one column (<=1024px) or two balanced columns.
 * Shared by real photo cards and loading skeletons so both line up exactly.
 */
function MasonryGallery({ items, isSingleColumn, renderItem, busy = false }) {
  const columns = isSingleColumn
    ? [items]
    : [items.filter((_, index) => index % 2 === 0), items.filter((_, index) => index % 2 === 1)];

  return (
    <section className="portfolio-masonry" aria-busy={busy || undefined}>
      {columns.map((column, index) => (
        <div
          className="masonry-column"
          key={index}
          style={isSingleColumn ? { width: "100%" } : undefined}
        >
          {column.map(renderItem)}
        </div>
      ))}
    </section>
  );
}

export function SkeletonCard({ className }) {
  return <div className={`frame image-card is-loading ${className}`} aria-hidden="true" />;
}

function ImageCard({ image, className, onOpen }) {
  // "loading" -> shimmer over the placeholder colour; "loaded" -> photo fades
  // in; "error" -> shimmer stops so a broken photo doesn't look forever busy.
  const [status, setStatus] = useState("loading");

  return (
    <button
      type="button"
      className={`frame image-card ${className} is-${status}`}
      onClick={() => onOpen(image)}
      onContextMenu={(e) => e.preventDefault()}
      aria-label={`Open ${image.alt}`}
      style={{ backgroundColor: image.placeholder }}
    >
      <img
        src={image.src}
        srcSet={image.srcSet}
        sizes={image.srcSet ? GALLERY_SIZES : undefined}
        alt={image.alt}
        // The first photos are what visitors see first: fetch them now and
        // ahead of everything else. The rest wait until they are near view.
        loading={image.priority ? "eager" : "lazy"}
        fetchPriority={image.priority ? "high" : "auto"}
        decoding="async"
        onLoad={() => setStatus("loaded")}
        onError={() => setStatus("error")}
        style={{
          objectPosition: image.position ?? "50% 50%",
          userSelect: "none",
          WebkitUserDrag: "none",
        }}
        onContextMenu={(e) => e.preventDefault()}
        onDragStart={(e) => e.preventDefault()}
      />
    </button>
  );
}

/** Shape Convex photo rows (already in display order) for the gallery. */
function toGalleryImages(rows) {
  return rows
    .map((row, index) => ({
      ...toDisplayImage(row),
      alt: row.fileName,
      position: "50% 50%",
      className: CARD_SHAPES[index % CARD_SHAPES.length],
      placeholder: row.placeholder ?? DEFAULT_PLACEHOLDER,
      priority: index < 2,
    }))
    .filter((image) => image.src !== null);
}

/**
 * A complete photo gallery: skeletons while `rows` is undefined, then cards
 * revealed in pages as the visitor scrolls. `resetKey` restarts paging (e.g.
 * when moving between categories).
 */
export function PhotoGallery({ rows, onOpen, resetKey, emptyMessage = null }) {
  const isSingleColumn = useIsSingleColumn();
  const isLoading = rows === undefined;
  const images = isLoading ? [] : toGalleryImages(rows);

  const { visible, hasMore, showMore } = useProgressiveList(images, {
    pageSize: PAGE_SIZE,
    resetKey,
  });
  const { ref: loadMoreRef, isSupported: autoLoads } = useInfiniteScroll({
    onLoadMore: showMore,
    enabled: hasMore,
    watch: visible.length,
  });

  if (isLoading) {
    const skeletons = CARD_SHAPES.concat(CARD_SHAPES).slice(0, SKELETON_COUNT);
    return (
      <MasonryGallery
        busy
        items={skeletons}
        isSingleColumn={isSingleColumn}
        renderItem={(shape, index) => <SkeletonCard key={index} className={shape} />}
      />
    );
  }

  if (images.length === 0 && emptyMessage) {
    return <p className="gallery-empty">{emptyMessage}</p>;
  }

  return (
    <>
      <MasonryGallery
        items={visible}
        isSingleColumn={isSingleColumn}
        renderItem={(image) => (
          <ImageCard key={image.src} image={image} className={image.className} onOpen={onOpen} />
        )}
      />
      {hasMore ? (
        <div className="load-more-wrap" ref={loadMoreRef}>
          {/* Scrolling near this marker loads the next batch automatically.
              The button only appears in browsers without IntersectionObserver. */}
          {autoLoads ? null : (
            <button type="button" className="load-more-button" onClick={showMore}>
              Load more
            </button>
          )}
        </div>
      ) : null}
    </>
  );
}
