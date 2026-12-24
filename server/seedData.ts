import crypto from 'node:crypto';
import {
  APP_MODULES,
  PERMISSION_ACTIONS,
  buildCodeDescription,
  type AppSettings,
  type BagComposition,
  type BatchComposition,
  type CountComposition,
  type FabricComposition,
  type ModulePermissions,
  type PackingComposition,
  type PlyComposition,
  type QualityRecord,
  type RoleRecord,
  type SliverComposition,
} from '../shared/types.ts';

function uid(): string {
  return crypto.randomUUID();
}

const NOW = new Date().toISOString();
const SEED_ACTOR = 'System Migration';

export function buildAllPermissions(value: boolean): ModulePermissions {
  const perms = {} as ModulePermissions;
  for (const mod of APP_MODULES) {
    perms[mod.key] = {};
    for (const act of PERMISSION_ACTIONS) {
      perms[mod.key][act.key] = value;
    }
  }
  return perms;
}

export function createSeedRoles(): RoleRecord[] {
  const superAdminPerms = buildAllPermissions(true);

  const adminPerms = buildAllPermissions(true);
  adminPerms.settings = { access: true, read: true, edit: true, manage: true, write: true };

  const qualityManagerPerms = buildAllPermissions(false);
  for (const key of ['dashboard', 'composition', 'quality_creation', 'quality_approval', 'buyer_description', 'reports'] as const) {
    qualityManagerPerms[key] = {
      access: true,
      read: true,
      create: true,
      write: true,
      edit: true,
      delete: key !== 'reports',
      approve: key === 'quality_approval',
      reject: key === 'quality_approval',
      print: true,
      export: true,
      import: key === 'composition',
      manage: false,
      full_access: false,
    };
  }
  qualityManagerPerms.audit_logs = { access: true, read: true, export: true };

  const standardPerms = buildAllPermissions(false);
  standardPerms.dashboard = { access: true, read: true };
  standardPerms.composition = { access: true, read: true, create: true, write: true, edit: true, print: true, export: true };
  standardPerms.quality_creation = { access: true, read: true, create: true, write: true, edit: true, print: true, export: true };
  standardPerms.quality_approval = { access: true, read: true, print: true };
  standardPerms.buyer_description = { access: true, read: true, create: true, write: true, edit: true, print: true };
  standardPerms.reports = { access: true, read: true, print: true, export: true };

  const readOnlyPerms = buildAllPermissions(false);
  for (const key of ['dashboard', 'composition', 'quality_creation', 'quality_approval', 'buyer_description', 'reports'] as const) {
    readOnlyPerms[key] = { access: true, read: true, print: true };
  }

  return [
    {
      id: 'role-super-admin',
      name: 'Super Administrator',
      description: 'Full unrestricted control across all Velora 2.0 modules, users, roles, sessions, and audit logs.',
      isSystem: true,
      permissions: superAdminPerms,
      createdAt: NOW,
      updatedAt: NOW,
    },
    {
      id: 'role-admin',
      name: 'Administrator',
      description: 'Operational administrator with user management, role configuration, session control, and full master access.',
      isSystem: true,
      permissions: adminPerms,
      createdAt: NOW,
      updatedAt: NOW,
    },
    {
      id: 'role-quality-manager',
      name: 'Quality Manager',
      description: 'Manages compositions, quality creation, approval/rejection workflows, buyer descriptions, and reports.',
      isSystem: false,
      permissions: qualityManagerPerms,
      createdAt: NOW,
      updatedAt: NOW,
    },
    {
      id: 'role-standard',
      name: 'Standard User',
      description: 'Creates and updates compositions, draft qualities, and buyer descriptions without approval rights.',
      isSystem: true,
      permissions: standardPerms,
      createdAt: NOW,
      updatedAt: NOW,
    },
    {
      id: 'role-readonly',
      name: 'Read-Only User',
      description: 'View and print access to authorized quality specifications and composition masters.',
      isSystem: true,
      permissions: readOnlyPerms,
      createdAt: NOW,
      updatedAt: NOW,
    },
  ];
}

export function createSeedSettings(): AppSettings {
  return {
    organizationName: 'Bally Jute Company Limited',
    plantLocation: 'Howrah, West Bengal',
    sessionTimeoutMinutes: 15,
    sessionWarningMinutes: 2,
    maxFailedLoginAttempts: 5,
    lockoutDurationMinutes: 5,
    defaultStandardMoisture: 17.5,
    databaseTargetName: process.env.PGDATABASE || 'velora2.0',
    updatedAt: NOW,
    updatedBy: SEED_ACTOR,
  };
}

function base(isActive = true) {
  return {
    id: uid(),
    isActive,
    createdAt: NOW,
    updatedAt: NOW,
    createdBy: SEED_ACTOR,
    updatedBy: SEED_ACTOR,
  };
}

export function createSeedPacking(): PackingComposition[] {
  return [
    { ...base(), codeNo: 1, quantity: 0, uom: 'Actual', type: 'Fabric', packageForm: 'Actual' },
    { ...base(), codeNo: 2, quantity: 400, uom: 'Pcs', type: 'Bag', packageForm: 'Bales' },
    { ...base(false), codeNo: 3, quantity: 300, uom: 'Pcs', type: 'Bag', packageForm: 'Bales' },
    { ...base(), codeNo: 4, quantity: 1000, uom: 'Mtr', type: 'Fabric', packageForm: 'Meters' },
    { ...base(), codeNo: 5, quantity: 2000, uom: 'Yds', type: 'Fabric', packageForm: 'Yards' },
    { ...base(), codeNo: 6, quantity: 1000, uom: 'Yds', type: 'Fabric', packageForm: 'Yards' },
    { ...base(), codeNo: 7, quantity: 500, uom: 'Mtr', type: 'Fabric', packageForm: 'Bales' },
    { ...base(), codeNo: 8, quantity: 25, uom: 'Mtr', type: 'Fabric', packageForm: 'Rolls' },
    { ...base(), codeNo: 369, quantity: 50, uom: 'Pcs', type: 'Bag', packageForm: 'Box' },
    { ...base(), codeNo: 370, quantity: 29, uom: 'Pcs', type: 'Bag', packageForm: 'Box' },
    { ...base(), codeNo: 371, quantity: 28, uom: 'Pcs', type: 'Bag', packageForm: 'Box' },
    { ...base(), codeNo: 372, quantity: 30, uom: 'Pcs', type: 'Bag', packageForm: 'Box' },
  ];
}

export function createSeedCountWarp(): CountComposition[] {
  return [
    { ...base(), codeNo: 1, count: 6, numberOfPly: 1 },
    { ...base(), codeNo: 2, count: 7, numberOfPly: 1 },
    { ...base(), codeNo: 3, count: 6.5, numberOfPly: 1 },
    { ...base(), codeNo: 4, count: 7.5, numberOfPly: 1 },
    { ...base(), codeNo: 5, count: 8, numberOfPly: 1 },
    { ...base(), codeNo: 6, count: 8.5, numberOfPly: 1 },
    { ...base(), codeNo: 7, count: 9, numberOfPly: 1 },
    { ...base(), codeNo: 8, count: 9.5, numberOfPly: 1 },
  ];
}

export function createSeedCountWeft(): CountComposition[] {
  return [
    { ...base(), codeNo: 1, count: 6.5, numberOfPly: 1 },
    { ...base(), codeNo: 2, count: 7, numberOfPly: 1 },
    { ...base(), codeNo: 3, count: 7.5, numberOfPly: 1 },
    { ...base(), codeNo: 4, count: 8, numberOfPly: 1 },
    { ...base(), codeNo: 5, count: 8.5, numberOfPly: 1 },
    { ...base(), codeNo: 6, count: 9, numberOfPly: 1 },
    { ...base(), codeNo: 7, count: 10, numberOfPly: 1 },
    { ...base(), codeNo: 8, count: 12, numberOfPly: 1 },
  ];
}

export function createSeedFabric(): FabricComposition[] {
  return [
    {
      ...base(),
      codeNo: 1301,
      quality: 'Hessian',
      noOfThreads: null,
      cgsWidth: 137,
      cgsEnds: 47,
      cgsPicks: 43,
      cgsGsm: 270,
      cgsGmsMtr: 370,
      fpsWidth: 54,
      fpsEnds: 12,
      fpsPicks: 11,
      fpsOzsYd: 13.05,
      weightOz: 10.9,
      lengthInch: 36,
      warpPct: 50,
      weftPct: 50,
    },
    {
      ...base(),
      codeNo: 1302,
      quality: 'Hessian',
      noOfThreads: null,
      cgsWidth: 129.54,
      cgsEnds: 51,
      cgsPicks: 47,
      cgsGsm: 260,
      cgsGmsMtr: 336.804,
      fpsWidth: 51,
      fpsEnds: 13,
      fpsPicks: 12,
      fpsOzsYd: 10.86,
      weightOz: 10.86,
      lengthInch: 36,
      warpPct: 52,
      weftPct: 48,
    },
    {
      ...base(),
      codeNo: 1303,
      quality: 'Hessian',
      noOfThreads: null,
      cgsWidth: 91.44,
      cgsEnds: 34,
      cgsPicks: 31,
      cgsGsm: 198,
      cgsGmsMtr: 181.05,
      fpsWidth: 36,
      fpsEnds: 8,
      fpsPicks: 8,
      fpsOzsYd: 5.84,
      weightOz: 5.84,
      lengthInch: 36,
      warpPct: 50,
      weftPct: 50,
    },
    {
      ...base(),
      codeNo: 1304,
      quality: 'Juco',
      noOfThreads: null,
      cgsWidth: 129.54,
      cgsEnds: null,
      cgsPicks: null,
      cgsGsm: 260,
      cgsGmsMtr: 260,
      fpsWidth: 51,
      fpsEnds: null,
      fpsPicks: null,
      fpsOzsYd: 7.67,
      weightOz: null,
      lengthInch: null,
      warpPct: null,
      weftPct: null,
    },
    {
      ...base(),
      codeNo: 1305,
      quality: 'Jute Tape',
      noOfThreads: null,
      cgsWidth: 15,
      cgsEnds: 26,
      cgsPicks: 21,
      cgsGsm: 130,
      cgsGmsMtr: 19.5,
      fpsWidth: 5.91,
      fpsEnds: 6.6,
      fpsPicks: 5.3,
      fpsOzsYd: 0.69,
      weightOz: 0.69,
      lengthInch: 36,
      warpPct: 55,
      weftPct: 45,
    },
  ];
}

export function createSeedFinisherDrawingWarp(): SliverComposition[] {
  return [
    { ...base(false), codeNo: 1, count: 6, sliverWeightLbs: 120 },
    { ...base(), codeNo: 2, count: 6.5, sliverWeightLbs: 120 },
    { ...base(), codeNo: 3, count: 7, sliverWeightLbs: 120 },
    { ...base(), codeNo: 4, count: 7.5, sliverWeightLbs: 120 },
    { ...base(), codeNo: 5, count: 8, sliverWeightLbs: 140 },
    { ...base(), codeNo: 6, count: 8.5, sliverWeightLbs: 140 },
    { ...base(), codeNo: 7, count: 9, sliverWeightLbs: 145 },
    { ...base(), codeNo: 8, count: 9.5, sliverWeightLbs: 145 },
  ];
}

export function createSeedFinisherDrawingWeft(): SliverComposition[] {
  return [
    { ...base(), codeNo: 1, count: 6, sliverWeightLbs: 120 },
    { ...base(), codeNo: 2, count: 6.5, sliverWeightLbs: 120 },
    { ...base(), codeNo: 3, count: 7, sliverWeightLbs: 120 },
    { ...base(), codeNo: 4, count: 7.5, sliverWeightLbs: 120 },
    { ...base(), codeNo: 5, count: 8, sliverWeightLbs: 140 },
    { ...base(), codeNo: 6, count: 8.5, sliverWeightLbs: 140 },
    { ...base(), codeNo: 7, count: 9, sliverWeightLbs: 145 },
    { ...base(), codeNo: 8, count: 9.5, sliverWeightLbs: 145 },
  ];
}

export function createSeedPly(): PlyComposition[] {
  return [
    { ...base(), codeNo: 1, count: 9.5, ply: 3 },
    { ...base(), codeNo: 2, count: 28, ply: 2 },
    { ...base(), codeNo: 3, count: 20, ply: 2 },
    { ...base(), codeNo: 4, count: 12, ply: 3 },
    { ...base(), codeNo: 5, count: 28, ply: 3 },
    { ...base(), codeNo: 6, count: 7.5, ply: 2 },
    { ...base(), codeNo: 7, count: 20, ply: 3 },
    { ...base(), codeNo: 8, count: 36, ply: 3 },
  ];
}

export function createSeedFinisherCardWarp(): SliverComposition[] {
  return [
    { ...base(), codeNo: 1, count: 6, sliverWeightLbs: 14.5 },
    { ...base(), codeNo: 2, count: 6.5, sliverWeightLbs: 14.5 },
    { ...base(), codeNo: 3, count: 7, sliverWeightLbs: 14.5 },
    { ...base(), codeNo: 4, count: 7.5, sliverWeightLbs: 14.5 },
    { ...base(), codeNo: 5, count: 8, sliverWeightLbs: 15.5 },
    { ...base(), codeNo: 6, count: 8.5, sliverWeightLbs: 15.5 },
    { ...base(), codeNo: 7, count: 9, sliverWeightLbs: 15.5 },
    { ...base(), codeNo: 8, count: 9.5, sliverWeightLbs: 16 },
  ];
}

export function createSeedFinisherCardWeft(): SliverComposition[] {
  return [
    { ...base(), codeNo: 25, count: 7.5, sliverWeightLbs: 15.5 },
    { ...base(), codeNo: 26, count: 9, sliverWeightLbs: 15 },
    { ...base(), codeNo: 29, count: 6.5, sliverWeightLbs: 15 },
    { ...base(false), codeNo: 30, count: 8, sliverWeightLbs: 15 },
    { ...base(), codeNo: 31, count: 32, sliverWeightLbs: 15 },
    { ...base(), codeNo: 32, count: 10, sliverWeightLbs: 15 },
    { ...base(), codeNo: 33, count: 9.5, sliverWeightLbs: 15 },
    { ...base(), codeNo: 37, count: 8.5, sliverWeightLbs: 15 },
  ];
}

export function createSeedBatchWarp(): BatchComposition[] {
  return [
    {
      ...base(),
      codeNo: 1,
      count: 7,
      batchName: 'Laxmi',
      items: [
        { batch: 'BTE (NB) FFS', percentage: 66, juteReqd: 925.71 },
        { batch: 'Daisee TD4', percentage: 34, juteReqd: 476.88 },
      ],
      totalPercentage: 100,
      totalJuteReqd: 1402.59,
    },
    {
      ...base(),
      codeNo: 2,
      count: 8,
      batchName: 'Hessian',
      items: [
        { batch: 'Semi Northern TD5', percentage: 70, juteReqd: 899.14 },
        { batch: 'Lower Assam TD6', percentage: 30, juteReqd: 385.35 },
      ],
      totalPercentage: 100,
      totalJuteReqd: 1284.49,
    },
  ];
}

export function createSeedBatchWeft(): BatchComposition[] {
  return [
    {
      ...base(),
      codeNo: 1,
      count: 7,
      batchName: 'Laxmi',
      items: [
        { batch: 'Daisee TD4', percentage: 34, juteReqd: 476.88 },
        { batch: 'BTE (NB) FFS', percentage: 66, juteReqd: 925.71 },
      ],
      totalPercentage: 100,
      totalJuteReqd: 1402.59,
    },
    {
      ...base(),
      codeNo: 2,
      count: 8,
      batchName: 'Hessian',
      items: [
        { batch: 'Lower Assam TD6', percentage: 30, juteReqd: 385.35 },
        { batch: 'Semi Northern TD5', percentage: 70, juteReqd: 899.14 },
      ],
      totalPercentage: 100,
      totalJuteReqd: 1284.49,
    },
  ];
}

export function createSeedBag(): BagComposition[] {
  return [
    {
      ...base(),
      codeNo: 1,
      bagType: 'Normal',
      cgsLengthCms: 57,
      cgsWidth1Cms: 94,
      cgsWidth2Cms: null,
      gmsPerBag: 580,
      fpsLengthInch: 22.5,
      fpsWidth1Inch: 37,
      fpsWidth2Inch: null,
      ozsPerBag: 20.458,
    },
    {
      ...base(),
      codeNo: 2,
      bagType: 'Normal',
      cgsLengthCms: 67.5,
      cgsWidth1Cms: 91.5,
      cgsWidth2Cms: null,
      gmsPerBag: 950,
      fpsLengthInch: 26.5,
      fpsWidth1Inch: 36,
      fpsWidth2Inch: null,
      ozsPerBag: 33.51,
    },
    {
      ...base(),
      codeNo: 281,
      bagType: 'Normal',
      cgsLengthCms: 33,
      cgsWidth1Cms: 44,
      cgsWidth2Cms: null,
      gmsPerBag: 251,
      fpsLengthInch: 12.992,
      fpsWidth1Inch: 17.323,
      fpsWidth2Inch: null,
      ozsPerBag: 8.854,
    },
    {
      ...base(),
      codeNo: 282,
      bagType: 'Normal',
      cgsLengthCms: 38,
      cgsWidth1Cms: 39.5,
      cgsWidth2Cms: null,
      gmsPerBag: 253,
      fpsLengthInch: 15,
      fpsWidth1Inch: 16,
      fpsWidth2Inch: null,
      ozsPerBag: 8.9,
    },
  ];
}

function makeQuality(
  partial: Partial<QualityRecord> & {
    qualityCode: number;
    endProduct: QualityRecord['endProduct'];
    qualityGroup: string;
    groupDescription: string;
    qualityNameCgs: string;
    qualityNameFps: string;
    hsnCode: string;
    status: QualityRecord['status'];
  }
): QualityRecord {
  const rec: QualityRecord = {
    ...base(),
    oldQualityCode: '',
    oddQuality: false,
    baleWeightKgs: null,
    packsheetWeightKgs: null,
    batchCode: '',
    standardMoisture: 17.5,
    noOfChatak: null,
    chatakConversionRate: null,
    twistPerInch: null,
    targetEfficiency: null,
    deliverySpeedRpm: null,
    calculationShot: null,
    rate: null,
    effectiveFrom: '2026-12-01',
    targetProductionDoffKg: null,
    targetProdPerMachineKg: null,
    standardProduction: null,
    standardSpindles: null,
    inputOutputRatio: null,
    factor: null,
    swTwReqdPerYard: null,
    finisherLength: null,
    pCode: 0,
    fCode: 0,
    wasCode: 0,
    wfsCode: 0,
    tCode: 0,
    wadCode: 0,
    wfdCode: 0,
    wafCode: 0,
    wffCode: 0,
    wabCode: 0,
    wfbCode: 0,
    bCode: 0,
    codeDescription: '',
    approvalReason: '',
    approvedBy: partial.status === 'Pending' ? '' : SEED_ACTOR,
    approvedAt: partial.status === 'Pending' ? null : NOW,
    buyerDescriptions: [],
    ...partial,
  };
  rec.codeDescription = buildCodeDescription(rec);
  return rec;
}

export function createSeedQualities(): QualityRecord[] {
  return [
    makeQuality({
      qualityCode: 10996,
      endProduct: 'Fabric',
      qualityGroup: 'Hessian',
      groupDescription: 'HESSIAN CLOTH 137 CMS 47X43/DM - 270 GSM',
      qualityNameCgs: 'Hessian Cloth 137 Cms 47x43/Dm - 270 Gsm - 137 CMS - 47 X 43 - 370gms/mtr - 270GSM',
      qualityNameFps: 'Hessian Cloth 54" - 12x11 / Inch - 270 Gsm - 54" - 11.9 X 10.9 - 13.05 -OZS',
      hsnCode: '53101013',
      baleWeightKgs: 185,
      packsheetWeightKgs: null,
      pCode: 7,
      fCode: 1301,
      wasCode: 4,
      wfsCode: 4,
      wadCode: 4,
      wfdCode: 4,
      wafCode: 4,
      wffCode: 25,
      wabCode: 2,
      wfbCode: 2,
      batchCode: 'Hessian',
      targetEfficiency: 82,
      deliverySpeedRpm: 165,
      status: 'Approved',
      buyerDescriptions: [
        {
          id: uid(),
          description: '137 CMS - 47 X 43 - 370gms/mtr - 270GSM',
          createdAt: NOW,
          createdBy: SEED_ACTOR,
          updatedAt: NOW,
          updatedBy: SEED_ACTOR,
        },
      ],
    }),
    makeQuality({
      qualityCode: 10995,
      endProduct: 'Fabric',
      qualityGroup: 'Hessian',
      groupDescription: '129.54 cms (51 x 47) dm , 260 GSM Hessian Fabric',
      qualityNameCgs: '129.54 Cms ( 51 X 47 ) Dm , 260 Gsm Hessian Fabric - 129.54 CMS - 51 X 47 - 336.804gms/mtr - 260GSM',
      qualityNameFps: '51" ( 13 X 12 ) , 10.86 Oz/Yd Hessian Fabric - 51" - 13 X 12 - 10.86 -OZS',
      hsnCode: '53101013',
      baleWeightKgs: 168.402,
      packsheetWeightKgs: 1.26,
      pCode: 7,
      fCode: 1302,
      status: 'Approved',
      buyerDescriptions: [
        {
          id: uid(),
          description: '129.54 cms (51 x 47) dm - 260 GSM Export Hessian Fabric',
          createdAt: NOW,
          createdBy: SEED_ACTOR,
          updatedAt: NOW,
          updatedBy: SEED_ACTOR,
        },
      ],
    }),
    makeQuality({
      qualityCode: 10994,
      endProduct: 'Fabric',
      qualityGroup: 'Hessian',
      groupDescription: '91.44 cms (34 x 31) dm , 198 GSM Hessian Fabric',
      qualityNameCgs: '91.44 Cms ( 34 X 31 ) Dm , 198 Gsm Hessian Fabric - 91.44 CMS - 34 X 31 - 181.05gms/mtr - 198GSM',
      qualityNameFps: '36" ( 8 X 8 ) , 5.84 Oz/Yd Hessian Fabric - 36" - 8 X 8 - 5.84 -OZS',
      hsnCode: '53101013',
      baleWeightKgs: 331.128,
      packsheetWeightKgs: 2.483,
      pCode: 5,
      fCode: 1303,
      status: 'Approved',
      buyerDescriptions: [
        {
          id: uid(),
          description: '36" (8x8) 5.84 Oz/Yd Natural Hessian Roll',
          createdAt: NOW,
          createdBy: SEED_ACTOR,
          updatedAt: NOW,
          updatedBy: SEED_ACTOR,
        },
      ],
    }),
    makeQuality({
      qualityCode: 10993,
      endProduct: 'Bag',
      qualityGroup: 'Shopping Bag',
      groupDescription: 'Laminated Nat Jute bag with bottom gusset & inner cotton lining, of size 53w x 31h x 20bg cms, round cotton webbing handles 50cm T2T',
      qualityNameCgs: 'Laminated Nat Jute Bag With Bottom Gusset & Inner Cotton Lining, Of Size 53w X 31h X 20bg Cms, Round Cotton Webbing Handles 50cm T2t - 31 cms X 53cms - 245gms/bag',
      qualityNameFps: 'Laminated Nat Jute Bag With Bottom Gusset & Inner Cotton Lining, Of Size 53w X 31h X 20bg Cms, Round Cotton Webbing Handles 50cm T2t - 12.205" X 20.866 - 8.642OZS/bag',
      hsnCode: '42022230',
      baleWeightKgs: 14.5,
      packsheetWeightKgs: 14.5,
      pCode: 369,
      fCode: 1304,
      bCode: 281,
      status: 'Approved',
      buyerDescriptions: [
        {
          id: uid(),
          description: 'Laminated Nat Jute Tote Bag 53x31x20 cm with Cotton Lining',
          createdAt: NOW,
          createdBy: SEED_ACTOR,
          updatedAt: NOW,
          updatedBy: SEED_ACTOR,
        },
      ],
    }),
    makeQuality({
      qualityCode: 10992,
      endProduct: 'Fabric',
      qualityGroup: 'Tape & Webbing',
      groupDescription: 'JUTE TAPE 15 CMS, 26X21/DM, 130 GSM',
      qualityNameCgs: 'Jute Tape 15 Cms, 26x21/Dm, 130 Gsm - 15 CMS - 26 X 21 - 19.5gms/mtr - 130GSM',
      qualityNameFps: 'Jute Tape 15 Cms, 26x21/Dm, 130 Gsm - 5.91" - 6.6 X 5.3 - .69 -OZS',
      hsnCode: '53101099',
      pCode: 8,
      fCode: 1305,
      status: 'Approved',
    }),
    makeQuality({
      qualityCode: 10989,
      oldQualityCode: '5503',
      endProduct: 'Yarn',
      qualityGroup: 'Yarn/Twine',
      groupDescription: '7.5 lb X 1 PLY',
      qualityNameCgs: '7.5 Lb X 1 Ply - 7.5 lbs. X 1 Ply',
      qualityNameFps: '7.5 Lb X 1 Ply - 7.5 lbs. X 1 Ply',
      hsnCode: '53071010',
      wasCode: 4,
      wadCode: 4,
      wafCode: 4,
      wabCode: 1,
      batchCode: 'Laxmi',
      twistPerInch: 2.8,
      targetEfficiency: 88,
      deliverySpeedRpm: 3900,
      standardProduction: 112.5,
      standardSpindles: 100,
      status: 'Approved',
    }),
    makeQuality({
      qualityCode: 10986,
      oldQualityCode: '2116',
      endProduct: 'Yarn',
      qualityGroup: 'Yarn/Twine',
      groupDescription: '8x2 PLY',
      qualityNameCgs: '8x2 Ply - 8 lbs. X 1 Ply',
      qualityNameFps: '8x2 Ply - 8 lbs. X 2 Ply',
      hsnCode: '53071010',
      wasCode: 5,
      tCode: 1,
      wadCode: 5,
      wafCode: 5,
      wabCode: 2,
      batchCode: 'Hessian',
      status: 'Approved',
    }),
    makeQuality({
      qualityCode: 10985,
      endProduct: 'Yarn',
      qualityGroup: 'Yarn/Twine',
      groupDescription: '8/2 PLY',
      qualityNameCgs: '8/2 Ply - 8 lbs. X 1 Ply',
      qualityNameFps: '8/2 Ply - 8 lbs. X 2 Ply',
      hsnCode: '53072000',
      wasCode: 5,
      status: 'Rejected',
      approvalReason: 'Duplicate composition detected against approved quality 10986. Verify twist specification.',
    }),
    makeQuality({
      qualityCode: 10984,
      endProduct: 'Bag',
      qualityGroup: 'Juco',
      groupDescription: 'NATURAL LAMINATED JUCO BAG',
      qualityNameCgs: 'Natural Laminated Juco Bag - 33 cms X 44cms - 251gms/bag',
      qualityNameFps: 'Natural Laminated Juco Bag - 12.992" X 17.323 - 8.854OZS/bag',
      hsnCode: '42022230',
      baleWeightKgs: 13.73,
      packsheetWeightKgs: 13.73,
      pCode: 369,
      fCode: 1304,
      bCode: 281,
      status: 'Approved',
    }),
    makeQuality({
      qualityCode: 10983,
      endProduct: 'Bag',
      qualityGroup: 'Shopping Bag',
      groupDescription: 'NAT LAM JUCO BAG WITH COT PADDED HANDLE',
      qualityNameCgs: 'Nat Lam Juco Bag With Cot Padded Handle - 33 cms X 44cms - 251gms/bag',
      qualityNameFps: 'Nat Lam Juco Bag With Cot Padded Handle - 12.992" X 17.323 - 8.854OZS/bag',
      hsnCode: '42022230',
      baleWeightKgs: null,
      packsheetWeightKgs: 13.73,
      pCode: 369,
      fCode: 1304,
      bCode: 281,
      status: 'Pending',
    }),
    makeQuality({
      qualityCode: 10982,
      endProduct: 'Bag',
      qualityGroup: 'Shopping Bag',
      groupDescription: 'JUTE SHOPPING BAG IN 15/14 NAT LAM FABRIC',
      qualityNameCgs: 'Jute Shopping Bag In 15/14 Nat Lam Fabric - 38 cms X 39.5cms - 253gms/bag',
      qualityNameFps: 'Jute Shopping Bag In 15/14 Nat Lam Fabric - 15" X 16 - 8.9OZS/bag',
      hsnCode: '42022230',
      baleWeightKgs: 8.637,
      packsheetWeightKgs: 8.637,
      pCode: 370,
      fCode: 1304,
      bCode: 282,
      status: 'Approved',
    }),
    makeQuality({
      qualityCode: 10981,
      endProduct: 'Bag',
      qualityGroup: 'Shopping Bag',
      groupDescription: 'LAM NAT JUTE BAG IN 15/14 FABRIC',
      qualityNameCgs: 'Lam Nat Jute Bag In 15/14 Fabric - 38 cms X 39.5cms - 253gms/bag',
      qualityNameFps: 'Lam Nat Jute Bag In 15/14 Fabric - 15" X 16 - 8.9OZS/bag',
      hsnCode: '42022230',
      baleWeightKgs: 8.384,
      packsheetWeightKgs: 8.384,
      pCode: 371,
      fCode: 1304,
      bCode: 282,
      status: 'Approved',
    }),
    makeQuality({
      qualityCode: 10980,
      endProduct: 'Bag',
      qualityGroup: 'Shopping Bag',
      groupDescription: 'NAT LAM JUTE BAG',
      qualityNameCgs: 'Nat Lam Jute Bag - 38 cms X 39.5cms - 253gms/bag',
      qualityNameFps: 'Nat Lam Jute Bag - 15" X 16 - 8.9OZS/bag',
      hsnCode: '42022230',
      baleWeightKgs: 8.89,
      packsheetWeightKgs: 8.89,
      pCode: 372,
      fCode: 1304,
      bCode: 282,
      status: 'Approved',
    }),
  ];
}
