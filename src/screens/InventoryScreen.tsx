import { useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { ArrowUpDown, Package, Pencil, Plus, ScanBarcode, Search } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { BackButton } from '@/components/BackButton';
import { ProductFormDialog } from '@/components/dialogs/ProductFormDialog';
import { StockMovementDialog } from '@/components/dialogs/StockMovementDialog';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { calculateProductStockMap } from '@/db/calculations';
import { db } from '@/db/database';
import type { Product } from '@/db/schemas';
import { formatPaiseToINR, multiplyPaiseByMilliQuantity } from '@/lib/money';
import { formatMilliQuantity } from '@/lib/quantity';
import { cn } from '@/lib/utils';
import { useAppStore } from '@/store/appStore';

type StockFilter = 'all' | 'low' | 'out';

export function InventoryScreen() {
  const { t } = useTranslation();
  const selectedProductId = useAppStore((s) => s.selectedProductId);
  const openProduct = useAppStore((s) => s.openProduct);
  const openBarcodeScanner = useAppStore((s) => s.openBarcodeScanner);
  const goBack = useAppStore((s) => s.goBack);

  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<StockFilter>('all');
  const [productDialogOpen, setProductDialogOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [movementTarget, setMovementTarget] = useState<{
    product: Product;
    type: 'purchase_in' | 'adjustment_in' | 'adjustment_out';
  } | null>(null);

  const products = useLiveQuery(
    () => db.products.filter((p) => p.deleted_at === null).sortBy('name'),
    [],
    [],
  );
  const movements = useLiveQuery(
    () =>
      db.stock_movements
        .filter((m) => m.deleted_at === null)
        .reverse()
        .sortBy('created_at'),
    [],
    [],
  );

  const stockMap = useMemo(() => calculateProductStockMap(movements), [movements]);

  const { totalStockValuePaise, lowCount, outCount } = useMemo(() => {
    let totalValue = 0;
    let low = 0;
    let out = 0;
    for (const p of products) {
      const stockMilli = stockMap.get(p.id) ?? 0;
      if (stockMilli > 0) {
        totalValue += multiplyPaiseByMilliQuantity(p.unit_price_paise, stockMilli);
      }
      if (stockMilli <= 0) out += 1;
      else if (stockMilli <= p.low_stock_threshold_milli) low += 1;
    }
    return { totalStockValuePaise: totalValue, lowCount: low, outCount: out };
  }, [products, stockMap]);

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return products.filter((p) => {
      const matchesQuery =
        !q ||
        p.name.toLowerCase().includes(q) ||
        p.sku.toLowerCase().includes(q) ||
        p.barcode.toLowerCase().includes(q);
      if (!matchesQuery) return false;
      const stockMilli = stockMap.get(p.id) ?? 0;
      if (filter === 'out') return stockMilli <= 0;
      if (filter === 'low') return stockMilli > 0 && stockMilli <= p.low_stock_threshold_milli;
      return true;
    });
  }, [products, search, filter, stockMap]);

  const selectedProduct = useMemo(
    () => products.find((p) => p.id === selectedProductId) ?? null,
    [products, selectedProductId],
  );

  const selectedProductMovements = useMemo(() => {
    if (!selectedProduct) return [];
    return movements.filter((m) => m.product_id === selectedProduct.id);
  }, [movements, selectedProduct]);

  if (selectedProduct) {
    const currentStock = stockMap.get(selectedProduct.id) ?? 0;
    return (
      <div className="space-y-4">
        <BackButton onClick={goBack} />

        <Card>
          <CardContent className="space-y-3 p-4">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h2 className="font-headline text-lg font-bold text-light-on-surface">
                  {selectedProduct.name}
                </h2>
                {(selectedProduct.barcode || selectedProduct.sku) && (
                  <p className="font-mono text-xs text-light-on-surface-variant">
                    {[selectedProduct.barcode, selectedProduct.sku].filter(Boolean).join(' · ')}
                  </p>
                )}
              </div>
              <div className="flex items-center gap-1.5">
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  aria-label={t('barcode.editProductBtn')}
                  onClick={() => {
                    setEditingProduct(selectedProduct);
                    setProductDialogOpen(true);
                  }}
                >
                  <Pencil className="h-4 w-4" />
                </Button>
                <Badge
                  variant={
                    currentStock <= 0
                      ? 'destructive'
                      : currentStock <= selectedProduct.low_stock_threshold_milli
                        ? 'amber'
                        : 'emerald'
                  }
                >
                  {currentStock <= 0
                    ? t('inventory.outOfStock')
                    : currentStock <= selectedProduct.low_stock_threshold_milli
                      ? t('inventory.lowStock')
                      : t('inventory.inStock')}
                </Badge>
              </div>
            </div>

            <div className="flex items-baseline justify-between rounded-[12px] bg-light-surface-container-low p-3">
              <div>
                <p className="font-label text-xs text-light-on-surface-variant">
                  {t('inventory.currentStock')}
                </p>
                <p className="font-headline text-2xl font-bold tabular-nums text-light-on-surface">
                  {formatMilliQuantity(currentStock)} {t(`units.${selectedProduct.unit}`)}
                </p>
              </div>
              <div className="text-right">
                <p className="font-label text-xs text-light-on-surface-variant">
                  {t('inventory.sellingPrice')}
                </p>
                <p className="font-headline text-base font-bold tabular-nums text-light-primary">
                  {formatPaiseToINR(selectedProduct.unit_price_paise, { alwaysShowPaise: true })}
                </p>
                {selectedProduct.purchase_price_paise > 0 && (
                  <p className="font-mono text-[11px] tabular-nums text-light-on-surface-variant">
                    {t('barcode.purchaseShort')}:{' '}
                    {formatPaiseToINR(selectedProduct.purchase_price_paise, {
                      alwaysShowPaise: true,
                    })}
                  </p>
                )}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <Button
                type="button"
                variant="emerald"
                size="sm"
                onClick={() =>
                  setMovementTarget({ product: selectedProduct, type: 'purchase_in' })
                }
              >
                <Plus className="h-4 w-4" />
                <span>{t('inventory.stockIn')}</span>
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() =>
                  setMovementTarget({ product: selectedProduct, type: 'adjustment_out' })
                }
              >
                <ArrowUpDown className="h-4 w-4" />
                <span>{t('inventory.adjustStock')}</span>
              </Button>
            </div>
          </CardContent>
        </Card>

        <div className="space-y-2">
          <h3 className="font-label text-xs font-bold uppercase tracking-wider text-light-on-surface-variant">
            {t('inventory.movementHistory')}
          </h3>

          {selectedProductMovements.length === 0 ? (
            <Card className="border-dashed">
              <CardContent className="py-8 text-center text-xs text-light-on-surface-variant">
                {t('inventory.noMovements')}
              </CardContent>
            </Card>
          ) : (
            selectedProductMovements.map((mov) => (
              <Card key={mov.id}>
                <CardContent className="flex items-center justify-between gap-2 p-3.5">
                  <div className="min-w-0">
                    <p className="font-title text-xs font-semibold text-light-on-surface">
                      {t(`movementTypes.${mov.movement_type}`)}
                    </p>
                    <p className="mt-0.5 truncate font-mono text-[11px] text-light-on-surface-variant">
                      {new Date(mov.created_at).toLocaleString()}
                      {mov.note ? ` · ${mov.note}` : ''}
                    </p>
                  </div>
                  <p
                    className={`shrink-0 font-headline text-sm font-bold tabular-nums ${
                      mov.quantity_delta_milli > 0 ? 'text-success' : 'text-light-error'
                    }`}
                  >
                    {formatMilliQuantity(mov.quantity_delta_milli, true)}{' '}
                    {t(`units.${selectedProduct.unit}`)}
                  </p>
                </CardContent>
              </Card>
            ))
          )}
        </div>

        <StockMovementDialog
          product={movementTarget?.product ?? null}
          defaultType={movementTarget?.type}
          onOpenChange={(open) => {
            if (!open) setMovementTarget(null);
          }}
        />
        <ProductFormDialog
          open={productDialogOpen}
          onOpenChange={(open) => {
            setProductDialogOpen(open);
            if (!open) setEditingProduct(null);
          }}
          existingProduct={editingProduct}
        />
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="-mb-1">
        <BackButton />
      </div>

      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <h1 className="font-headline text-2xl font-bold text-light-on-surface">
            {t('inventory.title')}
          </h1>
          <p className="font-body text-xs text-light-on-surface-variant tabular-nums">
            {t('inventory.subtitle', {
              count: products.length,
              value: formatPaiseToINR(totalStockValuePaise, { alwaysShowPaise: true }),
            })}
          </p>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          <button
            type="button"
            onClick={() => openBarcodeScanner('inventory')}
            className="inline-flex shrink-0 items-center justify-center gap-1 rounded-[10px] border border-light-primary bg-light-surface-variant px-2.5 py-2 font-label text-xs font-semibold text-light-primary transition-colors duration-120 hover:opacity-90"
          >
            <ScanBarcode className="h-4 w-4" aria-hidden="true" />
            <span>{t('inventory.scanBarcode')}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setEditingProduct(null);
              setProductDialogOpen(true);
            }}
            className="inline-flex shrink-0 items-center justify-center gap-1 rounded-[10px] bg-light-primary px-2.5 py-2 font-label text-xs font-semibold text-light-on-primary transition-colors duration-120 hover:bg-light-primary-container"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            <span>{t('inventory.addProduct')}</span>
          </button>
        </div>
      </div>

      {/* Search & Filter Chips */}
      <div className="flex flex-col gap-3">
        <label className="relative flex items-center">
          <Search
            className="pointer-events-none absolute left-3 h-4 w-4 text-light-on-surface-variant"
            aria-hidden="true"
          />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t('inventory.searchProducts')}
            aria-label={t('inventory.searchProducts')}
            className="w-full rounded-[10px] border border-light-outline-variant bg-light-surface-container-lowest py-2.5 pl-10 pr-3 font-body text-sm text-light-on-surface placeholder:text-light-on-surface-variant focus:border-light-primary focus:outline-none focus:ring-2 focus:ring-light-primary"
          />
        </label>

        <div className="flex items-center gap-2 overflow-x-auto pb-1" role="group" aria-label="Filter inventory">
          {(
            [
              { id: 'all', label: t('inventory.filterAll', { count: products.length }) },
              { id: 'low', label: t('inventory.filterLow', { count: lowCount }) },
              { id: 'out', label: t('inventory.filterOut', { count: outCount }) },
            ] as const
          ).map((chip) => {
            const active = filter === chip.id;
            return (
              <button
                key={chip.id}
                type="button"
                onClick={() => setFilter(chip.id)}
                className={cn(
                  'shrink-0 rounded-full px-3 py-1 font-label text-xs font-semibold transition-colors duration-120',
                  active
                    ? 'bg-light-primary text-light-on-primary'
                    : 'border border-light-outline-variant bg-light-surface-container-lowest text-light-on-surface-variant hover:bg-light-surface-container-low',
                )}
              >
                {chip.label}
              </button>
            );
          })}
        </div>
      </div>

      {products.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-[12px] border border-dashed border-light-outline-variant bg-light-surface-container-lowest px-4 py-10 text-center">
          <div className="mb-3 rounded-full bg-light-surface-variant p-3 text-light-primary">
            <Package className="h-6 w-6" aria-hidden="true" />
          </div>
          <p className="font-title text-sm font-semibold text-light-on-surface">
            {t('inventory.emptyTitle')}
          </p>
          <p className="mt-1 max-w-xs font-body text-xs text-light-on-surface-variant">
            {t('inventory.emptySubtitle')}
          </p>
          <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
            <button
              type="button"
              onClick={() => openBarcodeScanner('inventory')}
              className="inline-flex items-center gap-1.5 rounded-[10px] border border-light-primary bg-light-surface-variant px-3.5 py-2 font-label text-xs font-semibold text-light-primary"
            >
              <ScanBarcode className="h-4 w-4" aria-hidden="true" />
              <span>{t('inventory.scanBarcode')}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setEditingProduct(null);
                setProductDialogOpen(true);
              }}
              className="inline-flex items-center gap-1.5 rounded-[10px] bg-light-primary px-3.5 py-2 font-label text-xs font-semibold text-light-on-primary"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              <span>{t('inventory.addProduct')}</span>
            </button>
          </div>
        </div>
      ) : (
        <section aria-label="Stock items" className="flex flex-col gap-2">
          {filteredProducts.map((product) => {
            const stockMilli = stockMap.get(product.id) ?? 0;
            const isOut = stockMilli <= 0;
            const isLow = stockMilli > 0 && stockMilli <= product.low_stock_threshold_milli;

            return (
              <article
                key={product.id}
                className="flex items-center justify-between gap-3 rounded-[12px] border border-light-outline-variant bg-light-surface-container-lowest p-3"
              >
                <button
                  type="button"
                  onClick={() => openProduct(product.id)}
                  className="flex min-w-0 flex-1 flex-col gap-1 text-left"
                >
                  <div className="flex items-center gap-2">
                    <h2 className="truncate font-title text-base font-semibold text-light-on-surface">
                      {product.name}
                    </h2>
                    {isOut && <Badge variant="destructive">{t('inventory.outOfStock')}</Badge>}
                    {isLow && <Badge variant="amber">{t('inventory.lowStock')}</Badge>}
                  </div>
                  <p className="font-mono text-[11px] font-medium text-light-on-surface-variant tabular-nums">
                    {product.barcode ? `${product.barcode} · ` : product.sku ? `${product.sku} · ` : ''}
                    {formatPaiseToINR(product.unit_price_paise, { alwaysShowPaise: true })} /{' '}
                    {t(`units.${product.unit}`)}
                  </p>
                </button>

                <div className="flex shrink-0 items-center gap-2">
                  <button
                    type="button"
                    aria-label={`${t('inventory.adjustStock')} ${product.name}`}
                    disabled={isOut}
                    onClick={() => setMovementTarget({ product, type: 'adjustment_out' })}
                    className="h-8 w-8 rounded-[10px] border border-light-outline-variant bg-light-surface-container-low font-label text-sm font-semibold text-light-on-surface transition-colors disabled:opacity-40"
                  >
                    -
                  </button>
                  <span
                    className={cn(
                      'min-w-12 text-center font-headline text-sm font-semibold tabular-nums',
                      isOut ? 'text-light-error' : 'text-light-on-surface',
                    )}
                  >
                    {formatMilliQuantity(stockMilli)} {t(`units.${product.unit}`)}
                  </span>
                  <button
                    type="button"
                    aria-label={`${t('inventory.stockIn')} ${product.name}`}
                    onClick={() => setMovementTarget({ product, type: 'purchase_in' })}
                    className="h-8 w-8 rounded-[10px] border border-light-primary bg-light-surface-variant font-label text-sm font-semibold text-light-primary transition-colors hover:opacity-90"
                  >
                    +
                  </button>
                </div>
              </article>
            );
          })}
        </section>
      )}

      <ProductFormDialog
        open={productDialogOpen}
        onOpenChange={(open) => {
          setProductDialogOpen(open);
          if (!open) setEditingProduct(null);
        }}
        existingProduct={editingProduct}
      />
      <StockMovementDialog
        product={movementTarget?.product ?? null}
        defaultType={movementTarget?.type}
        onOpenChange={(open) => {
          if (!open) setMovementTarget(null);
        }}
      />
    </div>
  );
}
