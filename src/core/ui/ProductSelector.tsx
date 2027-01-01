import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, ChevronDown, ChevronRight, FolderTree, Lock, Search, X } from 'lucide-react';
import type {
  ProductDefinition,
  ProductGroupId,
  ProductGroupMeta,
} from '../types/product';

interface ProductSelectorProps {
  activeProductId: string;
  groups: readonly ProductGroupMeta[];
  products: readonly ProductDefinition[];
  onSelectProduct: (productId: string) => void;
  /** Compact inline pill variant for the 44px Top Command Bar */
  compact?: boolean;
}

function normalizeSearchText(str: string): string {
  return str
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/gi, 'd')
    .toLowerCase()
    .trim();
}

/**
 * Branching 7-group Product Selector with instant Vietnamese search for all 20 products.
 * Receives `groups` and `products` via props so `src/core/` stays 100% decoupled from `src/products/`.
 */
export function ProductSelector({
  activeProductId,
  groups,
  products,
  onSelectProduct,
  compact = false,
}: ProductSelectorProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [expandedGroups, setExpandedGroups] = useState<Record<ProductGroupId, boolean>>({
    ong_thang: true,
    con_thu: true,
    cut_vuong: false,
    z_vuong: false,
    te_chac: false,
    hop_gio: false,
    ong_phu_kien_tron: false,
  });
  const rootRef = useRef<HTMLDivElement | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  const activeProduct = useMemo(
    () => products.find((p) => p.id === activeProductId) ?? products[0],
    [activeProductId, products]
  );

  const normalizedQuery = useMemo(() => normalizeSearchText(query), [query]);

  const groupedProducts = useMemo(() => {
    const map = new Map<ProductGroupId, ProductDefinition[]>();
    for (const g of groups) map.set(g.id, []);
    for (const prod of products) {
      if (normalizedQuery) {
        const hay = normalizeSearchText(
          `${prod.name} ${prod.shortName ?? ''} ${prod.groupLabel} ${prod.description}`
        );
        if (!hay.includes(normalizedQuery)) continue;
      }
      const list = map.get(prod.group);
      if (list) list.push(prod);
    }
    return [...groups]
      .sort((a, b) => a.order - b.order)
      .map((g) => ({
        group: g,
        items: map.get(g.id) ?? [],
      }))
      .filter((entry) => entry.items.length > 0);
  }, [groups, products, normalizedQuery]);

  const readyCount = useMemo(
    () => products.filter((p) => p.status === 'active').length,
    [products]
  );

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: PointerEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    window.addEventListener('pointerdown', onPointerDown, true);
    window.addEventListener('keydown', onKey);
    const focusTimer = window.setTimeout(() => {
      searchInputRef.current?.focus();
    }, 10);
    return () => {
      window.clearTimeout(focusTimer);
      window.removeEventListener('pointerdown', onPointerDown, true);
      window.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const toggleGroup = (gid: ProductGroupId) => {
    setExpandedGroups((prev) => ({ ...prev, [gid]: !prev[gid] }));
  };

  return (
    <div
      ref={rootRef}
      className={
        compact
          ? 'relative shrink-0'
          : 'relative border-b border-[#202b3b] bg-[#0e141e] px-3 py-2'
      }
    >
      <button
        id="btn-product-selector"
        type="button"
        onClick={() => {
          setOpen((prev) => {
            if (prev) setQuery('');
            return !prev;
          });
        }}
        aria-expanded={open}
        aria-haspopup="tree"
        title={`Sản phẩm đang chọn: ${activeProduct?.name ?? ''} — Nhấn để đổi trong 7 nhóm (20 sản phẩm)`}
        className={`flex items-center justify-between gap-2 rounded-lg border text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/70 ${
          compact ? 'h-8 max-w-[205px] px-2.5 xl:max-w-[235px]' : 'w-full px-2.5 py-1.5'
        } ${
          open
            ? 'border-sky-500/60 bg-sky-500/15 text-white'
            : 'border-[#253347] bg-[#141d2b] text-slate-100 hover:border-sky-500/45 hover:bg-[#192538]'
        }`}
      >
        <div className="flex min-w-0 items-center gap-1.5">
          <FolderTree className="h-4 w-4 shrink-0 text-sky-400" />
          <span className="truncate text-xs font-semibold text-slate-100">
            {activeProduct?.shortName ?? activeProduct?.name ?? ''}
          </span>
        </div>
        <ChevronDown
          className={`h-3.5 w-3.5 shrink-0 text-slate-400 transition-transform ${
            open ? 'rotate-180 text-sky-300' : ''
          }`}
        />
      </button>

      {/* Branching 7-Group Product Tree Popover with Quick Search */}
      {open && (
        <div
          id="product-selector-tree"
          role="tree"
          aria-label="Danh mục sản phẩm ống gió"
          className={`cad-scroll absolute z-50 mt-1.5 max-h-[460px] overflow-y-auto rounded-xl border border-[#2b3c56] bg-[#0d141f]/98 p-2 shadow-2xl backdrop-blur-md ${
            compact ? 'left-0 w-[332px]' : 'right-3 left-3'
          }`}
        >
          <div className="mb-1.5 flex items-center justify-between px-1 text-[10px] font-semibold tracking-wider text-slate-400 uppercase">
            <span>Thư viện sản phẩm ({groups.length} nhóm • {products.length} mục)</span>
            <span className="font-mono text-[10px] text-emerald-300">{readyCount} sẵn sàng</span>
          </div>

          {/* Quick Search Bar for 20 Products */}
          <div className="relative mb-2">
            <Search
              aria-hidden="true"
              className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-slate-400"
            />
            <input
              ref={searchInputRef}
              id="input-product-search"
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Tìm nhanh theo tên hoặc nhóm (vd: Côn, Cút, Tê)..."
              aria-label="Tìm nhanh sản phẩm ống gió"
              className="w-full rounded-lg border border-[#25344b] bg-[#0a1019] py-1.5 pr-7 pl-8 text-[11.5px] text-slate-100 placeholder:text-slate-500 outline-none focus:border-sky-500/65"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery('')}
                aria-label="Xóa từ khóa tìm kiếm"
                className="absolute top-1/2 right-1.5 -translate-y-1/2 rounded p-0.5 text-slate-400 hover:bg-[#1b273a] hover:text-white"
              >
                <X className="h-3 w-3" />
              </button>
            )}
          </div>

          {groupedProducts.length === 0 ? (
            <div className="rounded-lg border border-[#1d283a] bg-[#101826] px-3 py-4 text-center text-[11px] text-slate-400">
              Không tìm thấy sản phẩm khớp với “{query}”.
            </div>
          ) : (
            <div className="space-y-1">
              {groupedProducts.map(({ group, items }) => {
                const isExpanded = normalizedQuery ? true : expandedGroups[group.id];
                const activeCount = items.filter((i) => i.status === 'active').length;
                return (
                  <div
                    key={group.id}
                    role="treeitem"
                    aria-expanded={isExpanded}
                    className="rounded-lg bg-[#111927]/80"
                  >
                    <button
                      id={`product-group-${group.id}`}
                      type="button"
                      onClick={() => toggleGroup(group.id)}
                      className="flex w-full items-center justify-between gap-1.5 rounded-lg px-2 py-1.5 text-left text-[11px] font-semibold text-slate-200 transition-colors hover:bg-[#192538] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/70"
                    >
                      <span className="flex min-w-0 items-center gap-1.5">
                        {isExpanded ? (
                          <ChevronDown className="h-3 w-3 shrink-0 text-sky-400" />
                        ) : (
                          <ChevronRight className="h-3 w-3 shrink-0 text-slate-400" />
                        )}
                        <span className="truncate">{group.label}</span>
                      </span>
                      <span className="shrink-0 font-mono text-[10px] text-slate-400">
                        {activeCount > 0 ? `${activeCount}/${items.length}` : `${items.length}`}
                      </span>
                    </button>

                    {isExpanded && (
                      <div className="space-y-0.5 pr-1.5 pb-1.5 pl-4">
                        {items.map((prod) => {
                          const isSelected = prod.id === activeProduct.id;
                          const isActive = prod.status === 'active';
                          return (
                            <button
                              key={prod.id}
                              id={`product-item-${prod.id}`}
                              type="button"
                              disabled={!isActive}
                              onClick={() => {
                                if (!isActive) return;
                                onSelectProduct(prod.id);
                                setOpen(false);
                                setQuery('');
                              }}
                              title={prod.description}
                              className={`flex w-full items-center justify-between gap-1.5 rounded-md border px-2 py-1.5 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/70 ${
                                isSelected
                                  ? 'border-sky-500/60 bg-sky-500/20 text-white'
                                  : isActive
                                    ? 'border-transparent bg-[#152031] text-slate-200 hover:border-sky-500/40 hover:bg-[#1b2940]'
                                    : 'cursor-not-allowed border-transparent bg-transparent text-slate-400/80'
                              }`}
                            >
                              <span className="min-w-0 flex-1 truncate text-[11px] font-medium">
                                {prod.name}
                              </span>

                              {isSelected ? (
                                <Check className="h-3.5 w-3.5 shrink-0 text-sky-300" />
                              ) : !isActive ? (
                                <span className="inline-flex shrink-0 items-center gap-0.5 rounded bg-slate-800/90 px-1.5 py-0.5 text-[10px] font-medium text-slate-400">
                                  <Lock className="h-2.5 w-2.5" />
                                  Chặng sau
                                </span>
                              ) : null}
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
