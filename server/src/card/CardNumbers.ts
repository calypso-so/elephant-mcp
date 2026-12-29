const MB = 1024 * 1024;
const GB = 1024 * MB;

type SizeUnit = "megabyte" | "gigabyte";

/**
 * Numbers as the card says them: in the viewer's own language.
 *
 * Compiled into the page; tested in Node, which has the same `Intl`.
 */
export class CardNumbers {
  private readonly tag: string | undefined;
  private readonly counts: Intl.NumberFormat;
  private readonly tenths: Intl.NumberFormat;
  private readonly dollars: Intl.NumberFormat;
  private readonly cents: Intl.NumberFormat;

  constructor(locale: string | undefined) {
    this.tag = CardNumbers.usable(locale);
    // Always grouped: Spanish would otherwise write 1500 beside 12.500.
    // "always" is newer than this build's type library knows.
    const grouped = (maximumFractionDigits: number) =>
      new Intl.NumberFormat(this.tag, {
        useGrouping: "always",
        maximumFractionDigits,
      } as unknown as Intl.NumberFormatOptions);
    this.counts = grouped(0);
    this.tenths = grouped(1);
    const priced = (cents: number) =>
      new Intl.NumberFormat(this.tag, {
        style: "currency",
        currency: "USD",
        currencyDisplay: "narrowSymbol",
        maximumFractionDigits: cents,
        minimumFractionDigits: cents,
      });
    this.dollars = priced(0);
    this.cents = priced(2);
  }

  /** "1,500", "1.500". */
  count(value: number): string {
    return this.counts.format(value);
  }

  /** "$39", "$9.99", "$7.50": a price in US dollars, with cents only when it has them. */
  usd(value: number): string {
    return Number.isInteger(value)
      ? this.dollars.format(value)
      : this.cents.format(value);
  }

  /** "12 MB", "1 GB", "1.5 GB": storage, in the units the plans are sold in. */
  size(bytes: number): string {
    const unit = CardNumbers.unitOf(bytes);
    return new Intl.NumberFormat(this.tag, {
      style: "unit",
      unit,
      maximumFractionDigits: unit === "gigabyte" ? 1 : 0,
    }).format(CardNumbers.amount(bytes, unit));
  }

  /**
   * How much of a ceiling is used, as `of` places the two: "12" and "50 MB"
   * when both read in one unit, "12 MB" and "1 GB" when they do not.
   */
  sizeOf(
    used: number,
    allowed: number,
    of: (used: string, allowed: string) => string,
  ): string {
    const unit = CardNumbers.unitOf(allowed);
    if (CardNumbers.unitOf(used) !== unit) {
      return of(this.size(used), this.size(allowed));
    }
    const said = unit === "gigabyte" ? this.tenths : this.counts;
    return of(said.format(CardNumbers.amount(used, unit)), this.size(allowed));
  }

  private static unitOf(bytes: number): SizeUnit {
    return bytes >= GB ? "gigabyte" : "megabyte";
  }

  /** Something saved is never said as nothing: the least is one megabyte. */
  private static amount(bytes: number, unit: SizeUnit): number {
    if (unit === "gigabyte") return Math.round((bytes / GB) * 10) / 10;
    return bytes > 0 ? Math.max(1, Math.round(bytes / MB)) : 0;
  }

  /** A host's locale as `Intl` takes it (`es_MX` is `es-MX`); none when it is not one. */
  private static usable(locale: string | undefined): string | undefined {
    const tag = (locale ?? "").trim().replace(/_/g, "-");
    if (!tag) return undefined;
    try {
      return Intl.getCanonicalLocales(tag)[0];
    } catch {
      return undefined;
    }
  }
}
