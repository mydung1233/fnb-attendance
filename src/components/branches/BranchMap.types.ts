export type BranchMapProps = {
  latitude: number | null;
  longitude: number | null;
  radiusM: number;
  branchId?: string | null;
  canCreateBranchTicket?: boolean;
  branchName?: string | null;
  locationReady?: boolean;
  locationConfirmed?: boolean;
  editable?: boolean;
  onMarkerMoved?: (latitude: number, longitude: number) => void;
  onLocationConfirmed?: () => void;
};
