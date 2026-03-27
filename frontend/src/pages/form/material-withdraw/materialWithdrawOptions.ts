export const MATERIAL_SECTION_OPTIONS = [
  "MFG2",
  "MFG1",
  "ENG1",
  "ENG2",
  "QA",
  "QE",
  "DEV",
  "MCA",
  "POS",
  "ADM",
  "SHE",
] as const;

export const MATERIAL_WITHDRAW_REASON_OPTIONS = [
  "Prototype",
  "Setup",
  "PM",
  "Trial & Test",
  "SQE Incoming",
  "Other",
] as const;

export const MATERIAL_PART_NAME_OPTIONS = [
  "Baseplate",
  "Flexure",
  "Loadbeam",
  "Hinge",
  "Shim",
  "Damper",
  "Preload Damper",
  "Milli-PZT",
  "Micro-PZT",
  "PZT",
] as const;

export const MATERIAL_REMARK_OPTIONS = ["New request", "Transfer"] as const;

export const MATERIAL_MODEL_OPTIONS = [
  "Irish 20.x",
  "Pine 5.2.x",
  "Pine 5.5.x",
  "Trident 3.x",
  "Trident 4.2.x",
  "Ranseur 1.x",
  "Kagra-L",
  "Trident 6.3.x",
  "Lithium",
] as const;

export const MATERIAL_TRANSFER_REMARK_OPTIONS = [
  "Return",
  "Transfer to Mass production",
  "Transfer to setup",
] as const;

export const MATERIAL_BUDGET_TYPE_OPTIONS = ["001", "002"] as const;

export const getMaterialBudgetType = (withdrawReason: string) => {
  if (!withdrawReason) return "";
  return withdrawReason === "Prototype" ? "001" : "002";
};
