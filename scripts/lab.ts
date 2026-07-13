/**
 * Run synthetic formation epochs from the command line (simulation lab). Every record it creates is
 * flagged simulated.  Usage: npm run lab -- [epochs]
 */
import { config } from "../src/platform/config";
import { buildDeps, consoleLogger } from "../src/platform/bootstrap";
import { runSimulationLab } from "../src/application/simulation";

const epochs = Number(process.argv[2] ?? 30);
const { deps, database } = buildDeps(config(), consoleLogger);
runSimulationLab(deps, epochs)
  .then((result) => {
    console.log(`Simulation lab: ${result.epochs} epochs, ${result.formed} formed, ${result.failed} not formed`);
    if (result.formed + result.failed > 0) {
      console.log(
        `Mean Brier (synthetic outcomes): network ${result.networkBrier.toFixed(4)} | naive ${result.naiveBrier.toFixed(4)} | equal ${result.equalBrier.toFixed(4)} | context pool ${result.contextPoolBrier.toFixed(4)}`,
      );
    }
  })
  .catch((error: unknown) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => database.close());
