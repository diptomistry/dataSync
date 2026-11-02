declare module "exceljs/dist/exceljs.min.js" {
  const exceljs: {
    Workbook?: new () => {
      xlsx: { load: (data: ArrayBuffer) => Promise<unknown> };
      worksheets: Array<{
        name: string;
        eachRow: (
          options: { includeEmpty: boolean },
          iterator: (row: { values: unknown }, rowNumber: number) => void,
        ) => void;
      }>;
    };
    default?: {
      Workbook: new () => {
        xlsx: { load: (data: ArrayBuffer) => Promise<unknown> };
        worksheets: Array<{
          name: string;
          eachRow: (
            options: { includeEmpty: boolean },
            iterator: (row: { values: unknown }, rowNumber: number) => void,
          ) => void;
        }>;
      };
    };
  };
  export default exceljs;
}
