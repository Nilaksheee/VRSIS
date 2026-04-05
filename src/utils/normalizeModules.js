export const normalizeModules = (modules = []) => {
  if (!Array.isArray(modules)) return [];

  const map = {};

  modules.forEach(item => {
    // Handle potential casing differences (Modules vs modules)
    const m = item.Modules || item.modules;
    const s = item.SubModules || item.subModules;

    if (!m) return;

    if (!map[m.ModuleID]) {
      map[m.ModuleID] = {
        moduleId: m.ModuleID,
        moduleName: m.ModuleShortName,
        icon: m.LogoIcon,
        subModules: []
      };
    }

    if (s) {
      map[m.ModuleID].subModules.push({
        subModuleId: s.SubModuleID,
        subModuleName: s.SubModuleShortName,
        action: s.ActionName,
        controller: s.ControllerName
      });
    }
  });

  return Object.values(map);
};
