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

  const desiredOrder = [
    "DASHBOARD",
    "MANAGE USERS",
    "MASTER DATA",
    "ANPR",
    "VIDES",
    "ATCC",
    "VMS",
    "MET",
    "ECB",
    "VASD",
    "TMCS",
    "E-CHALLAN",
    "REPORTS"
  ];

  const modulesArray = Object.values(map);

  // Create a set of all sub-module names for efficient lookup.
  const subModuleNames = new Set();
  modulesArray.forEach(m => {
    m.subModules.forEach(sm => {
      if (sm.subModuleName) {
        subModuleNames.add(sm.subModuleName.trim().toUpperCase());
      }
    });
  });

  // Filter out top-level modules that are already represented as sub-modules.
  const filteredModules = modulesArray.filter(m => {
    const moduleName = (m.moduleName || "").trim().toUpperCase();
    // Keep a module if it has its own sub-modules, or if it's not listed as a sub-module anywhere.
    return m.subModules.length > 0 || !subModuleNames.has(moduleName);
  });

  return filteredModules.sort((a, b) => {
    const nameA = (a.moduleName || "").trim().toUpperCase();
    const nameB = (b.moduleName || "").trim().toUpperCase();
    
    const indexA = desiredOrder.indexOf(nameA);
    const indexB = desiredOrder.indexOf(nameB);
    
    // Exact match in desiredOrder
    if (indexA !== -1 && indexB !== -1) return indexA - indexB;
    if (indexA !== -1) return -1;
    if (indexB !== -1) return 1;
    
    // Partial match (e.g., "REPORTS (NEW)" matches "REPORTS")
    const partialA = desiredOrder.findIndex(d => nameA.includes(d));
    const partialB = desiredOrder.findIndex(d => nameB.includes(d));
    
    if (partialA !== -1 && partialB !== -1) return partialA - partialB;
    if (partialA !== -1) return -1;
    if (partialB !== -1) return 1;

    return nameA.localeCompare(nameB);
  });
};
