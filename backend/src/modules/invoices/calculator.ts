import { AppError } from "../../middleware/errorHandler.js";

export interface LineItemInput {
  service_name: string;
  description?: string | null;
  quantity: number;
  rate: number;
  sort_order?: number;
}

export interface CalculatedLineItem extends LineItemInput {
  amount: number;
  amountFormatted: string;
  quantityFormatted: string;
  rateFormatted: string;
}

export interface InvoiceCalculationInput {
  items: LineItemInput[];
  discount?: number;
  gstEnabled?: boolean;
  taxRate?: number;
  advancePayment?: number;
  requestedStatus?: string;
}

export interface InvoiceCalculationResult {
  items: CalculatedLineItem[];
  subtotal: number;
  discount: number;
  taxRate: number;
  taxAmount: number;
  totalAmount: number;
  advancePayment: number;
  balanceDue: number;
  status: string;
  formatted: {
    subtotal: string;
    discount: string;
    taxRate: string;
    taxAmount: string;
    totalAmount: string;
    advancePayment: string;
    balanceDue: string;
  };
}

export function toPaise(value: number): number {
  if (!Number.isFinite(value)) {
    throw new AppError(400, "INVALID_AMOUNT", "Monetary amount must be a finite number.");
  }
  return Math.round(value * 100);
}

export function fromPaise(paise: number): number {
  return Number((paise / 100).toFixed(2));
}

export function formatPaise(paise: number): string {
  return (paise / 100).toFixed(2);
}

export function calculateInvoiceTotals(input: InvoiceCalculationInput): InvoiceCalculationResult {
  if (!Array.isArray(input.items) || input.items.length === 0) {
    throw new AppError(400, "INVALID_INVOICE_ITEMS", "Invoice must contain at least one line item.");
  }

  let subtotalPaise = 0;
  const calculatedItems: CalculatedLineItem[] = input.items.map((item, idx) => {
    const qty = Number(item.quantity);
    const rate = Number(item.rate);
    if (!Number.isFinite(qty) || qty <= 0) {
      throw new AppError(400, "INVALID_QUANTITY", `Item #${idx + 1} quantity must be positive.`);
    }
    if (!Number.isFinite(rate) || rate < 0) {
      throw new AppError(400, "INVALID_RATE", `Item #${idx + 1} rate must be non-negative.`);
    }

    const ratePaise = toPaise(rate);
    const amountPaise = Math.round(qty * ratePaise);
    subtotalPaise += amountPaise;

    return {
      service_name: item.service_name,
      description: item.description ?? null,
      quantity: Number(qty.toFixed(2)),
      rate: fromPaise(ratePaise),
      sort_order: item.sort_order ?? idx,
      amount: fromPaise(amountPaise),
      quantityFormatted: qty.toFixed(2),
      rateFormatted: formatPaise(ratePaise),
      amountFormatted: formatPaise(amountPaise),
    };
  });

  const discountPaise = toPaise(Number(input.discount ?? 0));
  if (discountPaise < 0) {
    throw new AppError(400, "INVALID_DISCOUNT", "Discount cannot be negative.");
  }
  if (discountPaise > subtotalPaise) {
    throw new AppError(400, "INVALID_DISCOUNT", "Discount cannot exceed subtotal.");
  }

  const taxablePaise = subtotalPaise - discountPaise;
  const effectiveTaxRate = input.gstEnabled ? Number(input.taxRate ?? 0) : 0;
  if (!Number.isFinite(effectiveTaxRate) || effectiveTaxRate < 0 || effectiveTaxRate > 100) {
    throw new AppError(400, "INVALID_TAX_RATE", "Tax rate must be between 0 and 100.");
  }

  const taxAmountPaise =
    effectiveTaxRate > 0 ? Math.round((taxablePaise * effectiveTaxRate) / 100) : 0;
  const totalAmountPaise = taxablePaise + taxAmountPaise;

  const advancePaise = toPaise(Number(input.advancePayment ?? 0));
  if (advancePaise < 0) {
    throw new AppError(400, "INVALID_PAYMENT", "Advance payment cannot be negative.");
  }
  if (advancePaise > totalAmountPaise) {
    throw new AppError(400, "PAYMENT_EXCEEDS_TOTAL", "Advance payment cannot exceed total invoice amount.");
  }

  const normalizedReqStatus = (input.requestedStatus ?? "Pending").trim();
  let status = normalizedReqStatus || "Pending";
  let balanceDuePaise = Math.max(0, totalAmountPaise - advancePaise);

  if (normalizedReqStatus.toLowerCase() === "void") {
    status = "Void";
    balanceDuePaise = 0;
  } else if (totalAmountPaise > 0 && advancePaise >= totalAmountPaise) {
    status = "Paid";
    balanceDuePaise = 0;
  } else if (normalizedReqStatus.toLowerCase() === "paid") {
    // Only mark Paid when total is zero or paid in full
    if (totalAmountPaise === 0) {
      status = "Paid";
      balanceDuePaise = 0;
    } else if (advancePaise > 0) {
      status = "Partial";
    } else {
      status = "Pending";
    }
  } else if (advancePaise > 0 && advancePaise < totalAmountPaise) {
    status = "Partial";
  }

  return {
    items: calculatedItems,
    subtotal: fromPaise(subtotalPaise),
    discount: fromPaise(discountPaise),
    taxRate: Number(effectiveTaxRate.toFixed(2)),
    taxAmount: fromPaise(taxAmountPaise),
    totalAmount: fromPaise(totalAmountPaise),
    advancePayment: fromPaise(advancePaise),
    balanceDue: fromPaise(balanceDuePaise),
    status,
    formatted: {
      subtotal: formatPaise(subtotalPaise),
      discount: formatPaise(discountPaise),
      taxRate: effectiveTaxRate.toFixed(2),
      taxAmount: formatPaise(taxAmountPaise),
      totalAmount: formatPaise(totalAmountPaise),
      advancePayment: formatPaise(advancePaise),
      balanceDue: formatPaise(balanceDuePaise),
    },
  };
}
