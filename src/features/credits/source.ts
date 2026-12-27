export type Chargeable = { readonly source: "real" };

type Sample = { readonly source: "exemplo" };

export type WithSource = Chargeable | Sample;
