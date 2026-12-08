export interface SeniorProspect {
  id: string
  companyName: string
  companySector?: string | null
  companyCity?: string | null
  companyPhone?: string | null
  status: string
  amount: number
  assignedTo?: string | null
  createdAt?: string | null
}

export interface OrgManagerItem {
  uid: string
  name: string
  email: string
  phone?: string | null
  orgRole: string
  segment?: string | null
  zone?: string | null
  displaySegment?: string | null
  seniorManagerUid?: string | null
  isCurrent: boolean
  isSenior: boolean
  createdAt?: string | null
}

export interface OrgExecutiveItem {
  uid: string
  name: string
  email: string
  customRoleLabel?: string | null
  segment?: string | null
  segments?: string[]
}

export interface InterimSegmentItem {
  segment: string
  zone?: string | null
  displaySegment?: string
  assignedAt?: string
  assignedByUid?: string
}

export interface OrgCoordinatorItem {
  uid: string
  name: string
  email: string
  phone?: string | null
  orgRole: string
  segment?: string | null
  zone?: string | null
  displaySegment?: string | null
  interimSegments?: InterimSegmentItem[]
  isPrimary?: boolean
  isCurrent?: boolean
  createdAt?: string | null
}

export interface UnassignedZoneItem {
  segment: string
  zone: string | null
  displaySegment: string
  interimByUid?: string | null
  interimByName?: string | null
}

export interface OrgData {
  orgCode: string
  orgRole: 'senior_manager' | 'team_manager'
  isSeniorManager: boolean
  isPrimarySeniorManager?: boolean
  primarySeniorManagerUid?: string | null
  segment?: string | null
  zone?: string | null
  displaySegment?: string | null
  interimSegments?: InterimSegmentItem[]
  seniorManagerUid?: string | null
  niu: string | null
  isVerified: boolean
  companyName: string
  sector?: string | null
  managers?: OrgManagerItem[]
  executives?: OrgExecutiveItem[]
  coordinators?: OrgCoordinatorItem[]
  availableSegments?: string[]
  unassignedZones?: UnassignedZoneItem[]
}

export type OrgSubView = 'supervision' | 'governance' | 'delegation'
