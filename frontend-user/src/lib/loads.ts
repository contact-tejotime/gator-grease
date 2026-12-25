/** A truck load as the technician sees it on the disposal run. */
export type TechLoad = {
  id: string;
  label: string;
  status: "open" | "disposed" | "closed";
  truck: { id: string; name: string; capacityGallons: number };
  pickups: {
    id: string;
    jobNumber: number | null;
    place: string | null;
    gallons: number;
  }[];
  collectedGallons: number;
  disposal: {
    disposedOn: string | null;
    gallonsReceived: number | null;
    ticketNumber: string | null;
    ticketPhotoFileId: string | null;
    operatorName: string | null;
    haulerName: string | null;
    haulerSignatureFileId: string | null;
    operatorSignatureFileId: string | null;
    note: string | null;
    recordedAt: string | null;
  } | null;
  gapGallons: number | null;
  gapText: string | null;
  signed: boolean;
};

export type TechLoadAnswer = {
  load: TechLoad;
  facility: { name: string | null } | null;
};
