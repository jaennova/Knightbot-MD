/**
 * Carga "sharp" de forma diferida.
 *
 * En Termux/Android "sharp" no tiene binarios precompilados y su compilación
 * puede fallar. Al cargarlo solo cuando un comando lo usa, el bot arranca
 * igual y únicamente esos comandos muestran un error amigable.
 */
let sharpModule = null

function loadSharp() {
    if (sharpModule) return sharpModule
    try {
        sharpModule = require('sharp')
        return sharpModule
    } catch (error) {
        const err = new Error(
            'Este comando necesita la librería "sharp", que no está disponible en este dispositivo. ' +
            'En Termux puedes intentar: pkg install libvips && npm install sharp --build-from-source'
        )
        err.cause = error
        throw err
    }
}

module.exports = function sharp(...args) {
    return loadSharp()(...args)
}
