export function multiTenantEnabled(): boolean {
  return process.env.MULTI_TENANT_ENABLED === "true";
}
