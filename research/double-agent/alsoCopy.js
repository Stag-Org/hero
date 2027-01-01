// eslint-disable-next-line import/no-extraneous-dependencies
const copyfiles = require('copyfiles');

void (async () => {
  await new Promise((resolve,reject) => {
    copyfiles(
      [
        'collect/certs/*',
        '.env*',
        `${__dirname}/build`,
      ],
      // copyfiles' API takes options here: "-e" and "-a" in the list were read as file names (#253)
      { all: true, exclude: '**/node_modules/**' },
      error => {
        if(error){reject(error);return;}
        // eslint-disable-next-line no-console
        console.log('Extra DA Files Copied');
        resolve();
      },
    );
  });
})().catch(error=>{console.error(error);process.exitCode=1;});
