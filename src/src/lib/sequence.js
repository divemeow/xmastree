// 一个只增不减的序号。树上和雪地上的东西都用它记下放上去的先后，撤销时取下最后放上去的那一件。
let sequence = 0;
export const nextOrder = () => sequence++;
