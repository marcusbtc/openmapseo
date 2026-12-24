type PriceText<T> = () => Promise<T>;

export const discountNoteText: PriceText<string | null> = async () => null;

export const regularPriceTemplate: PriceText<string> = async () => "";
