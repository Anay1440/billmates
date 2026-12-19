import {
  createImportJobResultSchema,
  exportAccountDataResultSchema,
  getExchangeRatesResultSchema,
  importJobSchema,
  importPreviewResultSchema,
  processImportJobResultSchema,
  type CreateImportJobInput,
  type CreateImportJobResult,
  type ExportAccountDataInput,
  type ExportAccountDataResult,
  type GetExchangeRatesInput,
  type GetExchangeRatesResult,
  type GetImportJobInput,
  type ImportJob,
  type ImportPreviewInput,
  type ImportPreviewResult,
  type ProcessImportJobInput,
  type ProcessImportJobResult,
} from "@billmates/schemas";
import { callBackend } from "../common/authHelpers";
export const previewImport = async (input: ImportPreviewInput) => {
  const data = await callBackend<ImportPreviewInput, ImportPreviewResult>("previewImport", input);
  return importPreviewResultSchema.parse(data);
};
export const createImportJob = async (input: CreateImportJobInput) => {
  const data = await callBackend<CreateImportJobInput, CreateImportJobResult>("createImportJob", input);
  return createImportJobResultSchema.parse(data);
};
export const undoImportJob = async (input: ProcessImportJobInput) => {
  const data = await callBackend<ProcessImportJobInput, ProcessImportJobResult>("undoImportJob", input);
  return processImportJobResultSchema.parse(data);
};
export const processImportJob = async (input: ProcessImportJobInput) => {
  const data = await callBackend<ProcessImportJobInput, ProcessImportJobResult>("processImportJob", input);
  return processImportJobResultSchema.parse(data);
};
export const getImportJob = async (input: GetImportJobInput) => {
  const data = await callBackend<GetImportJobInput, ImportJob>("getImportJob", input);
  return importJobSchema.parse(data);
};
export const exportAccountData = async (input: ExportAccountDataInput) => {
  const data = await callBackend<ExportAccountDataInput, ExportAccountDataResult>("exportAccountData", input);
  return exportAccountDataResultSchema.parse(data);
};
export const getExchangeRates = async (input: GetExchangeRatesInput) => {
  const data = await callBackend<GetExchangeRatesInput, GetExchangeRatesResult>("getExchangeRates", input);
  return getExchangeRatesResultSchema.parse(data);
};
