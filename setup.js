import {main, reportFailure} from "./installer.js";
main(process.argv[2]).catch(reportFailure);
