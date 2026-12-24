export const APP_MODULES = [
  { key: 'dashboard', label: 'Dashboard', description: 'Operational summary, pending approvals, and master statistics.' },
  { key: 'composition', label: 'Composition Masters', description: 'All 12 textile composition masters (P, WAS, WFS, F, WAD, WFD, T, WAF, WFF, WAB, WFB, B).' },
  { key: 'quality_creation', label: 'Quality Creation', description: 'Create, update, and match end-product qualities with composite code descriptors.' },
  { key: 'quality_approval', label: 'Quality Approval', description: 'Review pending quality specifications and approve or reject with reasons.' },
  { key: 'buyer_description', label: 'Buyer Description', description: 'Manage buyer-specific descriptions, bale weights, and packsheet weights.' },
  { key: 'reports', label: 'Reports & Export', description: 'Quality specification sheets, composition summaries, printing, CSV/JSON import and export.' },
  { key: 'users_roles', label: 'Users & Roles', description: 'User account lifecycle, custom roles, module/action permissions, and user overrides.' },
  { key: 'sessions', label: 'Active Sessions', description: 'Monitor active single-session logins and terminate user sessions.' },
  { key: 'audit_logs', label: 'Audit & Login History', description: 'Immutable activity tracking, security events, and authentication logs.' },
  { key: 'settings', label: 'Application Settings', description: 'System parameters, session timeout configuration, and organization profile.' },
] as const;

export type ModuleKey = (typeof APP_MODULES)[number]['key'];

export const PERMISSION_ACTIONS = [
  { key: 'access', label: 'Access' },
  { key: 'read', label: 'Read' },
  { key: 'create', label: 'Create' },
  { key: 'write', label: 'Write' },
  { key: 'edit', label: 'Edit' },
  { key: 'delete', label: 'Delete' },
  { key: 'approve', label: 'Approve' },
  { key: 'reject', label: 'Reject' },
  { key: 'print', label: 'Print' },
  { key: 'export', label: 'Export' },
  { key: 'import', label: 'Import' },
  { key: 'manage', label: 'Manage' },
  { key: 'full_access', label: 'Full Access' },
] as const;

export type PermissionAction = (typeof PERMISSION_ACTIONS)[number]['key'];

export type ModulePermissions = Record<ModuleKey, Partial<Record<PermissionAction, boolean>>>;
export type OverrideState = 'allow' | 'deny' | 'inherit';
export type UserPermissionOverrides = Partial<Record<ModuleKey, Partial<Record<PermissionAction, OverrideState>>>>;

export const END_PRODUCTS = [
  'Bag',
  'Sale Yarn',
  'Felt',
  'Knitted Fabric',
  'Square Sheet',
  'Fabric',
  'Webbing',
  'Twin',
  'Blended Yarn',
  'Blended Fabric',
  'Yarn',
  'Soil Saver',
] as const;

export type EndProduct = (typeof END_PRODUCTS)[number];

export const QUALITY_GROUPS = [
  'Shopping Bag',
  'Hessian',
  'Sacking',
  'Yarn/Twine',
  'Fabric',
  'Juco',
  'Blended',
  'Geotextile',
  'Tape & Webbing',
] as const;

export const PACKING_UOMS = ['Actual', 'Pcs', 'Mtr', 'Yds', 'Kg', 'Lbs', 'Rolls'] as const;
export const PACKING_TYPES = ['Fabric', 'Bag', 'Yarn', 'Twine', 'Felt', 'Webbing', 'Sheet'] as const;
export const BAG_TYPES = ['Normal', 'Square', 'Rectangular'] as const;
export type BagType = (typeof BAG_TYPES)[number];

export const COMPOSITION_TYPES = [
  'packing',
  'count_warp',
  'count_weft',
  'fabric',
  'finisher_drawing_warp',
  'finisher_drawing_weft',
  'ply',
  'finisher_card_warp',
  'finisher_card_weft',
  'batch_warp',
  'batch_weft',
  'bag',
] as const;

export type CompositionType = (typeof COMPOSITION_TYPES)[number];

export interface CompositionMeta {
  type: CompositionType;
  code: string;
  title: string;
  shortTitle: string;
  description: string;
}

export const COMPOSITION_META: CompositionMeta[] = [
  { type: 'packing', code: 'P', title: 'Unique Packing Qty & Form', shortTitle: 'Packing Qty & Form', description: 'Standardized packing quantities, units of measure, quality types, and packaging forms.' },
  { type: 'count_warp', code: 'WAS', title: 'Unique Count Number: Warp', shortTitle: 'Count Warp', description: 'Warp yarn count numbers and ply configurations.' },
  { type: 'count_weft', code: 'WFS', title: 'Unique Count Number: Weft', shortTitle: 'Count Weft', description: 'Weft yarn count numbers and ply configurations.' },
  { type: 'fabric', code: 'F', title: 'Unique Fabric Composition', shortTitle: 'Fabric Composition', description: 'Dual CGS/FPS fabric width, ends, picks, GSM, ozs/yd, and warp/weft mix percentages.' },
  { type: 'finisher_drawing_warp', code: 'WAD', title: 'Finisher Drawing: Warp', shortTitle: 'Finisher Drawing Warp', description: 'Warp sliver weight (lbs) specifications at finisher drawing stage.' },
  { type: 'finisher_drawing_weft', code: 'WFD', title: 'Finisher Drawing: Weft', shortTitle: 'Finisher Drawing Weft', description: 'Weft sliver weight (lbs) specifications at finisher drawing stage.' },
  { type: 'ply', code: 'T', title: 'Unique Ply Nos.', shortTitle: 'Ply Numbers', description: 'Count and ply combinations used for yarn and twine production.' },
  { type: 'finisher_card_warp', code: 'WAF', title: 'Finisher Card: Warp', shortTitle: 'Finisher Card Warp', description: 'Warp sliver weight (lbs) specifications at finisher card stage.' },
  { type: 'finisher_card_weft', code: 'WFF', title: 'Finisher Card: Weft', shortTitle: 'Finisher Card Weft', description: 'Weft sliver weight (lbs) specifications at finisher card stage.' },
  { type: 'batch_warp', code: 'WAB', title: 'Batch Composition: Warp', shortTitle: 'Batch Warp', description: 'Raw jute blend ratios and required quantities per warp count.' },
  { type: 'batch_weft', code: 'WFB', title: 'Batch Composition: Weft', shortTitle: 'Batch Weft', description: 'Raw jute blend ratios and required quantities per weft count.' },
  { type: 'bag', code: 'B', title: 'Unique Bag Composition', shortTitle: 'Bag Composition', description: 'Normal, square, and rectangular bag dimensions and weights in CGS and FPS.' },
];

export interface BaseAuditFields {
  id: string;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
  createdBy: string;
  updatedBy: string;
}

export interface PackingComposition extends BaseAuditFields {
  codeNo: number;
  quantity: number;
  uom: string;
  type: string;
  packageForm: string;
}

export interface CountComposition extends BaseAuditFields {
  codeNo: number;
  count: number;
  numberOfPly: number | null;
}

export interface FabricComposition extends BaseAuditFields {
  codeNo: number;
  quality: string;
  noOfThreads: number | null;
  cgsWidth: number | null;
  cgsEnds: number | null;
  cgsPicks: number | null;
  cgsGsm: number | null;
  cgsGmsMtr: number | null;
  fpsWidth: number | null;
  fpsEnds: number | null;
  fpsPicks: number | null;
  fpsOzsYd: number | null;
  weightOz: number | null;
  lengthInch: number | null;
  warpPct: number | null;
  weftPct: number | null;
}

export interface SliverComposition extends BaseAuditFields {
  codeNo: number;
  count: number;
  sliverWeightLbs: number;
}

export interface PlyComposition extends BaseAuditFields {
  codeNo: number;
  count: number;
  ply: number;
}

export interface BatchLineItem {
  batch: string;
  percentage: number;
  juteReqd: number;
}

export interface BatchComposition extends BaseAuditFields {
  codeNo: number;
  count: number;
  batchName: string;
  items: BatchLineItem[];
  totalPercentage: number;
  totalJuteReqd: number;
}

export interface BagComposition extends BaseAuditFields {
  codeNo: number;
  bagType: BagType;
  cgsLengthCms: number;
  cgsWidth1Cms: number;
  cgsWidth2Cms: number | null;
  gmsPerBag: number;
  fpsLengthInch: number;
  fpsWidth1Inch: number;
  fpsWidth2Inch: number | null;
  ozsPerBag: number;
}

export type QualityStatus = 'Pending' | 'Approved' | 'Rejected';

export interface BuyerDescriptionEntry {
  id: string;
  description: string;
  createdAt: string;
  createdBy: string;
  updatedAt: string;
  updatedBy: string;
}

export interface QualityRecord extends BaseAuditFields {
  qualityCode: number;
  oldQualityCode: string;
  endProduct: EndProduct;
  oddQuality: boolean;
  qualityGroup: string;
  groupDescription: string;
  baleWeightKgs: number | null;
  packsheetWeightKgs: number | null;
  qualityNameCgs: string;
  qualityNameFps: string;
  hsnCode: string;
  batchCode: string;
  standardMoisture: number | null;
  noOfChatak: number | null;
  chatakConversionRate: number | null;
  twistPerInch: number | null;
  targetEfficiency: number | null;
  deliverySpeedRpm: number | null;
  calculationShot: number | null;
  rate: number | null;
  effectiveFrom: string;
  targetProductionDoffKg: number | null;
  targetProdPerMachineKg: number | null;
  standardProduction: number | null;
  standardSpindles: number | null;
  inputOutputRatio: number | null;
  factor: number | null;
  swTwReqdPerYard: number | null;
  finisherLength: number | null;
  cgsQualityWarp?: string;
  fpsQualityWarp?: string;
  cgsQualityWeft?: string;
  fpsQualityWeft?: string;
  cutLength?: number | null;
  totalEnds?: number | null;

  // Linked composition codes (0 when unselected)
  pCode: number;
  fCode: number;
  wasCode: number;
  wfsCode: number;
  tCode: number;
  wadCode: number;
  wfdCode: number;
  wafCode: number;
  wffCode: number;
  wabCode: number;
  wfbCode: number;
  bCode: number;

  codeDescription: string;
  status: QualityStatus;
  approvalReason: string;
  approvedBy: string;
  approvedAt: string | null;

  buyerDescriptions: BuyerDescriptionEntry[];
}

export interface RoleRecord {
  id: string;
  name: string;
  description: string;
  isSystem: boolean;
  permissions: ModulePermissions;
  createdAt: string;
  updatedAt: string;
}

export type UserAccountStatus = 'active' | 'inactive' | 'suspended';

export interface SafeUser {
  id: string;
  username: string;
  fullName: string;
  email: string;
  department: string;
  status: UserAccountStatus;
  roleIds: string[];
  roles: { id: string; name: string }[];
  permissionOverrides: UserPermissionOverrides;
  effectivePermissions: ModulePermissions;
  lastLoginAt: string | null;
  failedLoginAttempts: number;
  lockedUntil: string | null;
  hasActiveSession?: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface ActiveSessionInfo {
  id: string;
  userId: string;
  username: string;
  fullName: string;
  ipAddress: string;
  userAgent: string;
  createdAt: string;
  lastActivityAt: string;
  expiresAt: string;
  isCurrent?: boolean;
}

export interface LoginHistoryEntry {
  id: string;
  userId: string | null;
  username: string;
  outcome: 'SUCCESS' | 'FAILED' | 'DUPLICATE_BLOCKED' | 'LOCKED' | 'LOGOUT' | 'TIMEOUT' | 'FORCED_LOGOUT';
  ipAddress: string;
  userAgent: string;
  reason: string;
  timestamp: string;
}

export interface AuditLogEntry {
  id: string;
  userId: string | null;
  username: string;
  module: string;
  action: string;
  recordRef: string;
  details: string;
  ipAddress: string;
  timestamp: string;
}

export interface AppSettings {
  organizationName: string;
  plantLocation: string;
  sessionTimeoutMinutes: number;
  sessionWarningMinutes: number;
  maxFailedLoginAttempts: number;
  lockoutDurationMinutes: number;
  defaultStandardMoisture: number;
  databaseTargetName: string;
  updatedAt: string;
  updatedBy: string;
}

export interface CompositionSummaryItem {
  type: CompositionType;
  code: string;
  title: string;
  shortTitle: string;
  description: string;
  total: number;
  active: number;
}

export interface QualityDetailResponse {
  quality: QualityRecord;
  compositions: {
    packing: PackingComposition | null;
    countWarp: CountComposition | null;
    countWeft: CountComposition | null;
    fabric: FabricComposition | null;
    finisherDrawingWarp: SliverComposition | null;
    finisherDrawingWeft: SliverComposition | null;
    ply: PlyComposition | null;
    finisherCardWarp: SliverComposition | null;
    finisherCardWeft: SliverComposition | null;
    batchWarp: BatchComposition | null;
    batchWeft: BatchComposition | null;
    bag: BagComposition | null;
  };
}

export function buildCodeDescription(parts: {
  pCode?: number;
  qualityCode: number;
  fCode?: number;
  wasCode?: number;
  wfsCode?: number;
  tCode?: number;
  wadCode?: number;
  wfdCode?: number;
  wafCode?: number;
  wffCode?: number;
  wabCode?: number;
  wfbCode?: number;
  bCode?: number;
}): string {
  const n = (v?: number) => (Number.isFinite(v) && (v as number) > 0 ? Math.trunc(v as number) : 0);
  return `P${n(parts.pCode)}-FG${n(parts.qualityCode)}-F${n(parts.fCode)}-WAS${n(parts.wasCode)}-WFS${n(parts.wfsCode)}-T${n(parts.tCode)}-WAD${n(parts.wadCode)}-WFD${n(parts.wfdCode)}-WAF${n(parts.wafCode)}-WFF${n(parts.wffCode)}-WAB${n(parts.wabCode)}-WFB${n(parts.wfbCode)}-B${n(parts.bCode)}`;
}

export function buildCompositionSignature(parts: {
  pCode?: number;
  fCode?: number;
  wasCode?: number;
  wfsCode?: number;
  tCode?: number;
  wadCode?: number;
  wfdCode?: number;
  wafCode?: number;
  wffCode?: number;
  wabCode?: number;
  wfbCode?: number;
  bCode?: number;
}): string {
  const n = (v?: number) => (Number.isFinite(v) && (v as number) > 0 ? Math.trunc(v as number) : 0);
  return `P${n(parts.pCode)}-F${n(parts.fCode)}-WAS${n(parts.wasCode)}-WFS${n(parts.wfsCode)}-T${n(parts.tCode)}-WAD${n(parts.wadCode)}-WFD${n(parts.wfdCode)}-WAF${n(parts.wafCode)}-WFF${n(parts.wffCode)}-WAB${n(parts.wabCode)}-WFB${n(parts.wfbCode)}-B${n(parts.bCode)}`;
}

export function cmsToInches(cms: number): number {
  return Number((cms / 2.54).toFixed(4));
}

export function inchesToCms(inches: number): number {
  return Number((inches * 2.54).toFixed(2));
}

export function gramsToOzs(grams: number): number {
  return Number((grams / 28.349523125).toFixed(4));
}

export function ozsToGrams(ozs: number): number {
  return Number((ozs * 28.349523125).toFixed(2));
}

export function gsmToOzsPerYd(gsm: number, widthCm: number): number {
  // 1 oz/yd = (gsm * (widthCm/100) * 0.9144) / 28.349523125
  if (!gsm || !widthCm) return 0;
  return Number(((gsm * (widthCm / 100) * 0.9144) / 28.349523125).toFixed(2));
}

export function gmsPerMeter(gsm: number, widthCm: number): number {
  if (!gsm || !widthCm) return 0;
  return Number((gsm * (widthCm / 100)).toFixed(3));
}

// ======================== APPROVED QUALITY FIELD LOCKS ========================

export type LockableQualityField =
  | 'qualityCode'
  | 'oldQualityCode'
  | 'qualityGroup'
  | 'groupDescription'
  | 'baleWeightKgs'
  | 'packsheetWeightKgs'
  | 'qualityNameCgs'
  | 'qualityNameFps'
  | 'hsnCode'
  | 'fCode'
  | 'wasCode'
  | 'wfsCode'
  | 'cgsQualityWarp'
  | 'fpsQualityWarp'
  | 'cgsQualityWeft'
  | 'fpsQualityWeft'
  | 'cutLength'
  | 'totalEnds'
  | 'standardMoisture'
  | 'noOfChatak'
  | 'chatakConversionRate';

export const YARN_END_PRODUCTS: readonly EndProduct[] = [
  'Yarn',
  'Twin',
  'Sale Yarn',
  'Blended Yarn',
];

export const BAG_END_PRODUCTS: readonly EndProduct[] = ['Bag'];

export const FABRIC_END_PRODUCTS: readonly EndProduct[] = [
  'Fabric',
  'Felt',
  'Knitted Fabric',
  'Square Sheet',
  'Webbing',
  'Blended Fabric',
  'Soil Saver',
];

export const QUALITY_FIELD_LABELS: Record<LockableQualityField, string> = {
  qualityCode: 'Quality Code',
  oldQualityCode: 'Old Quality Code',
  qualityGroup: 'Quality Group',
  groupDescription: 'Group Description',
  baleWeightKgs: 'Bale Weight (kgs)',
  packsheetWeightKgs: 'Packsheet Weight (kgs)',
  qualityNameCgs: 'Quality Name (CGS)',
  qualityNameFps: 'Quality Name (FPS)',
  hsnCode: 'HSN Code',
  fCode: 'Fabric Code',
  wasCode: 'CGS/FPS Quality (Warp)',
  wfsCode: 'CGS/FPS Quality (Weft)',
  cgsQualityWarp: 'CGS Quality (Warp)',
  fpsQualityWarp: 'FPS Quality (Warp)',
  cgsQualityWeft: 'CGS Quality (Weft)',
  fpsQualityWeft: 'FPS Quality (Weft)',
  cutLength: 'Cut Length',
  totalEnds: 'Total Ends',
  standardMoisture: 'Standard Moisture',
  noOfChatak: 'No. of Chatak',
  chatakConversionRate: 'Chatak Conversion Rate',
};

const LOCKED_FIELDS_YARN: readonly LockableQualityField[] = [
  'qualityCode',
  'oldQualityCode',
  'qualityGroup',
  'groupDescription',
  'qualityNameCgs',
  'qualityNameFps',
  'hsnCode',
  'standardMoisture',
];

const LOCKED_FIELDS_BAG: readonly LockableQualityField[] = [
  'qualityCode',
  'qualityGroup',
  'groupDescription',
  'baleWeightKgs',
  'packsheetWeightKgs',
  'qualityNameCgs',
  'qualityNameFps',
  'hsnCode',
  'fCode',
  'wasCode',
  'wfsCode',
  'cgsQualityWarp',
  'fpsQualityWarp',
  'cgsQualityWeft',
  'fpsQualityWeft',
  'cutLength',
  'standardMoisture',
];

const LOCKED_FIELDS_FABRIC: readonly LockableQualityField[] = [
  'qualityCode',
  'qualityGroup',
  'groupDescription',
  'qualityNameCgs',
  'qualityNameFps',
  'baleWeightKgs',
  'packsheetWeightKgs',
  'hsnCode',
  'totalEnds',
  'wasCode',
  'wfsCode',
  'cgsQualityWarp',
  'cgsQualityWeft',
  'standardMoisture',
  'noOfChatak',
  'chatakConversionRate',
  'oldQualityCode',
];

export function getLockedFieldsForEndProduct(endProduct: EndProduct): readonly LockableQualityField[] {
  if (BAG_END_PRODUCTS.includes(endProduct)) return LOCKED_FIELDS_BAG;
  if (FABRIC_END_PRODUCTS.includes(endProduct)) return LOCKED_FIELDS_FABRIC;
  return LOCKED_FIELDS_YARN;
}

export function isQualityAdmin(
  user:
    | {
        roleIds?: string[];
        roles?: { id: string; name: string }[];
      }
    | null
    | undefined
): boolean {
  if (!user) return false;
  if (user.roleIds?.some((id) => id === 'role-super-admin' || id === 'role-admin')) {
    return true;
  }
  if (
    user.roles?.some((r) => {
      const n = r.name.trim().toLowerCase();
      return n === 'super administrator' || n === 'administrator';
    })
  ) {
    return true;
  }
  return false;
}

