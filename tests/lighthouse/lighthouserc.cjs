// Lido pelo `lhci autorun`; o endereço do app e o perfil vêm de `full/run.mjs`.
const { configurar } = require('./orcamentos.mjs');

module.exports = configurar({ base: process.env.LH_BASE_URL, perfil: process.env.LH_PERFIL });
